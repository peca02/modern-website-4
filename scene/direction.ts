import type { Vector3 } from "three";
import { at, build, climax, climbStills, holdfastAt, layout, nightMix, nightStill, roomsAt, screensBetween, storm, thresholds, tide, timeOfDay, towerClosing, towerSweep, wayBackScreens } from "@/lib/beats";
import { clockworkStages, zoomShare } from "@/lib/build";
import { deck, roomIds, stair, storeys, walkAt, walkingEye, walkLength, wrapHalf, type StoreyId } from "@/lib/lighthouse/interior";
import { cableTop, clockwork, lamp, lens, lensPassage, railing } from "@/lib/lighthouse/lantern";
import { door, windows } from "@/lib/lighthouse/openings";
import { shipCourse, shipEye, shipPoint, shipStation, shipTurned, type ShipAttitude } from "@/lib/lighthouse/ship";
import { tideHeight } from "@/lib/lighthouse/tide";
import { bore, courses, sectionAzimuth } from "@/lib/lighthouse/tower";
import { clamp01, lerp, sample, smoothstep, type Key } from "@/lib/track";

/**
 * All scene timing: keyframe tracks over the story position, like a shot list. Story camera moves
 * (azimuth, distance, height, target) are the same on every screen; framing per screen shape is a lens
 * shift (setViewOffset) plus a field of view, so the subject looks the same and only stands elsewhere.
 */

export type Shape = "wide" | "portrait";

export function shapeOf(aspect: number): Shape {
  return aspect >= layout.wideAspect ? "wide" : "portrait";
}

/**
 * The screen shape (width / height) on which each shape's field of view is set. A narrower screen widens the view
 * so it keeps its horizontal extent and the subject stays clear of the text column; a wider one keeps the fov.
 */
const referenceAspect: Readonly<Record<Shape, number>> = { wide: 1.6, portrait: 375 / 812 };

/** The orbit camera: the story's camera outside the tower, posed round its axis (the rail takes over inside, poseAt). */
type Shot = {
  /** Orbit around the tower's axis in radians; 0 looks from +z toward the axis. */
  azimuth: number;
  distance: number;
  height: number;
  /** Height of the point on the axis the camera looks at. */
  targetY: number;
  /** Vertical field of view in degrees on the shape's reference screen (referenceAspect); narrower screens widen it. */
  fov: number;
  /** Where the view's centre lands on screen, as a fraction of the viewport from its centre (x right, y up). */
  shiftX: number;
  shiftY: number;
};

type PerShape = Readonly<Record<Shape, readonly Key[]>>;

/** The climb is first person and centred; Night's pull-back brings the subject right of centre (wide) or up (portrait). */
const climbIn = at("climb", 0);
const climbCentred = at("climb", 0.12);

/**
 * Low water (chapter 1): from off the reef's north-west end, looking along the strike toward the morning sun, so
 * the reef stands dark against the bright fog with the sun right of it, and a slow push-in while the tide falls.
 * The camera keeps its height, so the reef rises out of the falling water; still water stands at most 3.6 m in
 * this chapter and crests at most 1.33 m above it, so 9 m keeps the lens well clear.
 */
const lowWaterIn = at("low-water", 0);
const lowWaterOut = at("low-water", 1);
const lowWaterAzimuth = -2.06;

/**
 * Foundation (chapter 2): while the section opens the camera swings round from the low water view, off the sunlit
 * side, until it faces the cut with the reef broadside and the morning sun on its right; then it closes in slowly
 * while the bed is cut, the first course is laid, and the tide floods over the work and falls again. It looks down
 * enough to see into the bed, and the lens shift keeps the horizon behind the text on wide screens.
 */
const foundationFramed = at("foundation", 0.2);
const foundationOut = at("foundation", 1);

/**
 * Courses (chapter 3): the camera rises with the tower and looks down on the course being laid, a little more
 * steeply as the solid base nears its closing stone, so the dovetails of the top face read while the cut shows the
 * courses below; from the south-west, early in the day (lib/beats.ts), so the morning sun falls across from the right
 * and a little behind and the tower's shadow lies across the reef to the left.
 */
const coursesFramed = at("courses", 0.12);
const coursesClosing = at("courses", 0.6);
const coursesOut = at("courses", 0.9);

/**
 * The shaft (chapter 4): the camera rises with the course being laid (lib/build.ts courseSpans: the top reaches about
 * 15.6 m by shaft 0.15, 30 m by 0.5 and the deck, 44.9 m, by 0.86), looking down about 22° into the cut so the stair,
 * the tube and the beams read on the bore's back wall, its top course in frame. Noon passes over the chapter and the
 * sun moves west, from just west of the cut's face (azimuth −0.21 at 10:45) to well round it (−1.30 at 14:00); the
 * camera swings from Courses' south-west to south-east of the cut and back south-west with it, so the sun stays 35°
 * to 45° off the view, behind it, and lights the part of the back wall the camera sees; at the end it stands far
 * enough west that the crane's mast stays clear of the tower. Its last key holds the complete shaft (keyState.shaft).
 * On portrait the view widens as the tower grows, so all of it stays above the text, down to the reef.
 */
const shaftRising = at("shaft", 0.15);
const shaftMiddle = at("shaft", 0.5);
const shaftTop = at("shaft", 0.85);
const shaftOut = at("shaft", 0.95);

/**
 * Rooms (chapter 5): from the shaft's key state the camera comes down and in to the store, holding its bearing until it
 * is close enough that the crane's mast stays hidden behind the tower, then rises room by room (lib/beats.ts
 * build.storeys): it reaches each room as its furnishing starts, pushes in a little while the kept half's items arrive,
 * and rises to the next while that floor is laid, backing off a little on the way. It looks down about 20° into the cut
 * from about 10.5 m, over the open beams of the floor still to be laid above, and swings from near the cut's face round
 * to the south-west as it rises, so the weight tube hides little of what names each room (the store's casks, crates
 * and shelves, the kitchen's range, dresser and table, the bedroom's bunks, the sitting room's armchairs round their
 * table, the watch room's desk, clock and barometer), the mast stays hidden, and the afternoon sun, low in the west,
 * lights the tower's outer face beside the cut; from about 15:30 the cut face and the rooms stand in the sky's shade.
 * After the watch room it pulls back to see all five rooms furnished in section with the top in frame (keyState.rooms)
 * and holds that frame while the tower closes (lib/beats.ts towerClosing); it starts toward the top after the closing.
 * On wide screens the room stands right of the text, the tower's far side running out of frame; on portrait the room stands in the upper part and the
 * tower's lower storeys run on behind the text.
 */
const roomsDescent = roomsAt(0.04);
const storeIn = roomsAt(0.15);
const storeOut = roomsAt(0.23);
const kitchenIn = roomsAt(0.31);
const kitchenOut = roomsAt(0.43);
const bedroomIn = roomsAt(0.49);
const bedroomOut = roomsAt(0.59);
const sittingIn = roomsAt(0.66);
const sittingOut = roomsAt(0.74);
const watchIn = roomsAt(0.83);
const watchOut = roomsAt(0.92);
const roomsAll = roomsAt(0.99);
const towerClosed = towerClosing[1];
/**
 * Lantern and lens (chapter 6): from Rooms' pull-back the camera rises to the top and comes in close enough to name each
 * part as it arrives (lib/beats.ts build.lantern), looking down on the deck as its slabs are laid and on the cornice and
 * railing from the south-west, with the low sun across from the left; then it levels out as the frame, the glazing and
 * the dome rise, swinging round the cut's face to the south-east as the sun goes down, and reaches the lantern shot
 * before the lens's frame arrives: at the lantern's height, looking toward the sunset with the sun setting right of the
 * tower (sunDirection), the lens's frame inside read against the glazing and the sky. While the clockwork and the lamp
 * arrive it pulls back to the finished top against the afterglow, the horizon behind the lantern's base and behind the
 * text at the side on wide screens (keyState.lantern). On portrait the view widens so the whole top stands above the text.
 */
const lanternAzimuth = 0.83;
const deckIn = at("lantern", 0.06);
const corniceIn = at("lantern", 0.15);
const railingIn = at("lantern", 0.24);
const frameIn = at("lantern", 0.32);
const domeIn = at("lantern", 0.42);
const lanternShot = at("lantern", 0.55);
const lensFrameIn = at("lantern", 0.62);
const lensFrameOut = at("lantern", 0.78);
const lanternAll = at("lantern", 0.95);

/**
 * The climb (chapter 7): from Lantern and lens' key state the orbit comes round through the east, over the cut's east
 * edge to the kept side, and spirals down to rest before the door (lib/lighthouse/openings.ts door), close enough that
 * the door fills the frame. There the rail (railAt) takes over from rest: it walks in through the door's passage, round
 * the entrance floor and up every flight past the rooms to the deck, then up into the lantern past the clockwork, in
 * through the back's glass to the lamp and half round it to the central bullseye's side, where Night takes over.
 */
const doorStep = walkAt(0, { x: 0, y: 0, z: 0 });
const doorFace = Math.hypot(doorStep.x, doorStep.z);
const doorEye = doorStep.y + walkingEye;
/** The orbit stands at azimuth a at plan angle atan2(cos a, sin a), so this one faces the door along its axis. */
const doorAzimuth = Math.PI / 2 - wrapHalf(door.angle);
/** How far out from the door's face the orbit comes to rest, and how far below the eye it looks on the axis. */
const doorApproach = 3.2;
const doorLookDown = 1.1;
const climbSwing = at("climb", 0.05);
/** The orbit rests at the door here, where the rail starts; the rail stops at the bullseye's side. */
const atDoor = climbStills.door;
const railStop = at("climb", 0.98);
/** The rail takes over on the set curve while the orbit comes to rest and the rail starts (positions and targets, never angles). */
const railBlend = [atDoor - 0.004, atDoor + 0.004] as const;

/** Lengths along lensPassage from its first point, the end of the walking line at the climber's eye. */
const passageLengths: readonly number[] = lensPassage.reduce<number[]>((lengths, point, k) => {
  const before = lensPassage[k - 1];
  lengths.push(before ? (lengths[k - 1] ?? 0) + Math.hypot(point[0] - before[0], point[1] - before[1], point[2] - before[2]) : 0);
  return lengths;
}, []);
const passageAt = (k: number) => walkLength + (passageLengths[k] ?? 0);
/** Where the climb's rail ends: the central bullseye's side, on the focal plane (lensPassage's last point but one). */
const railEnd = passageAt(lensPassage.length - 2);
/** Where the walking line leaves the door's passage at the walking radius. */
const passageEnd = doorFace - stair.walking;

/**
 * Night (chapter 8): the rail stops at rest at the central bullseye's side, looking at the lamp (railEnd), and the eye
 * backs out along the bullseye's axis, still looking at the lamp, so the bullseye stays centred: quickly out through its
 * glass, then slowly while the bullseye, its rings and the panels beside it fill the frame, out through the glazing's
 * pane and over the railing; the field of view narrows as it pulls back, so the rings shrink into the lantern seen from
 * afar, and the lens shift moves the view to Night's framing. Once the lantern is small it comes down to the key state
 * (lib/beats.ts nightStill), the finished tower in section seen straight into the cut, looking level so its verticals
 * stand upright as in a sectional drawing, and holds it to the chapter's end. The bullseye faces the cut, so the rail's
 * last pose is the orbit's at the section's azimuth, railEnd's radius and the focal plane's height looking at the lamp:
 * the orbit takes over there without a blend.
 */
const exitFrom = lensPassage[lensPassage.length - 2] ?? [0, 0, 0];
const exitRadius = Math.hypot(exitFrom[0], exitFrom[2]);
/** Out of the bullseye's glass on its axis, its convex face beyond the camera's near plane (0.1 m, scene/Scene.tsx). */
const bullseyeClear = lens.focalLength + lens.bullseye.thickness + 0.12;
const exitGlass = at("climb", 0.995);
/**
 * From exitGlass to about The climb 0.9975 the frame holds nothing but the lens's rings on every screen shape (the
 * bullseye drawn whole in front of the eye, the panels beside it), and the rings refract only the computed environment
 * (lensCopyRest): nothing in view takes the hand lamp's light or changes with the section. The hand lamp goes out over
 * the first part of that span (to lampOut) and the section opens again near its end (sectionReopen).
 */
const lampOut = at("climb", 0.996);
/**
 * The section opens again at once, unseen (docs/ART_DIRECTION.md, Chapters, the section): from here the plane stands at
 * the axis and the cut-away half is hidden, the light through the cut returning with it, through Night and First light.
 * Scrolling back above it closes the tower again at once.
 */
export const sectionReopen = at("climb", 0.997);
/**
 * The lens's refraction of the scene behind it (High, scene/lantern/sceneCopy.ts) rests from the rail's stop until the
 * lamp lights in First light: inside the lens the copy is skipped anyway, and on the way out the panels would show in
 * it the shaft seen through the deck's hatch, whose light changes when the section opens again; so the rings refract
 * only the environment and the bullseye's image does not jump from the environment's bands to the copy as the eye
 * leaves the lens. It returns in the frame the lamp lights, whose light changes the lens's image anyway.
 */
export const lensCopyRest = railStop;
/** The bullseye, its rings and the panels beside it fill the frame until here; the view stays centred and as wide as in the climb. */
const ringsFilled = at("night", 0.08);
const exitRailing = at("night", 0.13);
/** The eye comes down from the focal plane to the key state's height from here, once the lantern is small. */
const nightDescent = at("night", 0.2);
const nightEnd = at("night", 1);
/** The key state: far enough out that the tower from the sea to the finial fits the frame, at about its middle's height. */
const nightShot = { distance: 90, height: 28 } as const;

/**
 * First light (chapter 9): Night's key state holds to Night's end; then, at the same distance and bearing, the eye rises
 * to the focal plane's height, still looking level so the tower's verticals stay upright, while the lens shift moves the
 * frame down over the tower: on wide screens the tower stays where Night left it, right of the text; on portrait the view
 * widens and lifts it whole above the text. It has arrived when "Wind the clockwork" answers (lib/beats.ts
 * thresholds.crankEnabled) and holds to the chapter's end. From the focal plane's height the opened tube shows from the
 * entrance floor to the deck, so the weight reads rising (its label, lib/beats.ts anchorSpans), and the beams, which
 * leave the lens level with a spread of about the flame's height over the focal length, sweep across the camera.
 * These tracks give the whole tower's frame; the clockwork's winding zooms it on the weight (zoomOnWeight).
 */
const firstLightFramed = thresholds.crankEnabled;
const firstLightOut = at("first-light", 1);
const firstLightShot = { height: lamp.focus[1], wideShiftY: 0.3, portraitFov: 58.5, portraitShiftY: 0.386 } as const;

/**
 * The eye's distance from the axis while it backs out: its logarithm (so the frame shrinks at an even rate) over the
 * screens scrolled since railStop (so the pace does not change where The climb's long chapter gives way to Night's),
 * sampled monotone: from rest at railEnd's radius, quickly out through the bullseye's glass, slowly while the rings fill
 * the frame, through the pane and over the railing, and on to the key state, where it comes to rest.
 */
const exitKeys: readonly Key[] = (
  [
    [railStop, exitRadius],
    [exitGlass, bullseyeClear],
    [ringsFilled, 2],
    [exitRailing, railing.radius + 0.4],
    [nightStill, nightShot.distance],
  ] as const
).map(([position, radius]): Key => [screensBetween(railStop, position), Math.log(radius)]);

function exitDistance(position: number): number {
  return Math.exp(sample(exitKeys, screensBetween(railStop, position), "monotone"));
}

/**
 * The rail before smoothing, at a distance along it: outside the door along its axis (negative distances), the walking
 * line at the climber's eye, then lensPassage, which goes on out along the central bullseye's axis beyond railEnd.
 */
function railRaw(distance: number, out: Point): Point {
  if (distance <= walkLength) {
    walkAt(distance, out);
    const outward = Math.max(-distance, 0);
    out.x += Math.cos(door.angle) * outward;
    out.y += walkingEye;
    out.z += Math.sin(door.angle) * outward;
    return out;
  }
  const along = distance - walkLength;
  let k = 1;
  while (k < lensPassage.length - 1 && (passageLengths[k] ?? 0) < along) k += 1;
  const a = lensPassage[k - 1];
  const b = lensPassage[k];
  if (!a || !b) return out;
  const from = passageLengths[k - 1] ?? 0;
  const to = passageLengths[k] ?? from;
  const t = to > from ? Math.min((along - from) / (to - from), 1) : 0;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
  out.z = a[2] + (b[2] - a[2]) * t;
  return out;
}

/**
 * The rail is the raw line averaged over a short stretch either side, so its corners (the passage turning onto the
 * walking line, a flight meeting its landing, the way up into the lens) are rounded and the eye never changes
 * direction at once. The stretch is 0.4 m on the walking line (the average stands about a centimetre inside its
 * circle), shorter in the lantern, whose turns are tight, and none at the rail's end, so it ends on lensPassage.
 */
const railSmoothing: readonly Key[] = [
  [walkLength - 0.5, 0.4],
  [passageAt(1), 0.15],
  [railEnd - 0.4, 0.15],
  [railEnd, 0],
];
const smoothingSamples = 4;
const rawPoint: Point = { x: 0, y: 0, z: 0 };

function railPoint(distance: number, out: Point): Point {
  const half = sample(railSmoothing, distance, "linear");
  let x = 0;
  let y = 0;
  let z = 0;
  for (let k = -smoothingSamples; k <= smoothingSamples; k += 1) {
    railRaw(distance + (k * half) / smoothingSamples, rawPoint);
    x += rawPoint.x;
    y += rawPoint.y;
    z += rawPoint.z;
  }
  const count = 2 * smoothingSamples + 1;
  out.x = x / count;
  out.y = y / count;
  out.z = z / count;
  return out;
}

/**
 * Where the eye looks: a short way ahead on the rail, up only part of the rise there (no roll); into each room as it
 * comes up through the room's floor, so its furniture shows; toward each window it passes close, so the dusk sea
 * shows through it; toward the clockwork as it comes up through the deck's hatch; and at the lamp from the way up into
 * the lens on.
 */
const look = {
  /** How far ahead along the rail the eye looks, how much of the rise there it looks up, and how far its target stands. */
  ahead: 2,
  pitch: 0.5,
  reach: 4,
} as const;

/**
 * A glance turns the look toward the point `toward` by up to `peak` of the way at `at` along the rail (further on
 * portrait, whose view is narrower, so what it looks at still stands near the middle), from `before`
 * metres ahead of it to `after` metres past it; meanwhile the eye goes `slow` times slower, on a plateau from a metre
 * before `at` to `after` past it, easing off over a metre either side.
 */
type Glance = {
  readonly at: number;
  readonly toward: Point;
  readonly before: number;
  readonly after: number;
  readonly peak: Readonly<Record<Shape, number>>;
  readonly slow: number;
};

/**
 * A window draws the look when the eye passes within `near` of its middle at the bore. Its glance ends soon after,
 * since past it the window falls behind and the look must come back before it would turn the other way; the look
 * aims `far` out along the window's axis, `dip` below the eye's level, at the sea.
 */
const windowGlance = { near: 0.6, before: 2, after: 1.7, peak: { wide: 0.85, portrait: 0.97 }, slow: 3, far: 60, dip: 0.05 } as const;

const windowGlances: readonly Glance[] = windows.flatMap((window): Glance[] => {
  const sill = courses[window.course]?.bottom ?? 0;
  const head = courses[window.course + window.courses - 1]?.top ?? sill;
  const middle = { x: Math.cos(window.angle) * bore, y: (sill + head) / 2, z: Math.sin(window.angle) * bore };
  const eye: Point = { x: 0, y: 0, z: 0 };
  let best = { gap: Infinity, at: 0, y: 0 };
  for (let distance = 0; distance <= walkLength; distance += 0.05) {
    railPoint(distance, eye);
    const gap = Math.hypot(eye.x - middle.x, eye.y - middle.y, eye.z - middle.z);
    if (gap < best.gap) best = { gap, at: distance, y: eye.y };
  }
  if (best.gap > windowGlance.near) return [];
  const { far, dip, before, after, peak, slow } = windowGlance;
  return [{ at: best.at, toward: { x: Math.cos(window.angle) * far, y: best.y - far * dip, z: Math.sin(window.angle) * far }, before, after, peak, slow }];
});

/** A room draws the look when the eye has come `above` over its floor, toward the axis `low` over the floor. */
const roomGlance = { above: 1.2, before: 2, after: 1.5, peak: { wide: 0.6, portrait: 0.75 }, slow: 1.8, low: 0.5 } as const;

const roomGlances: readonly Glance[] = roomIds.map((room): Glance => {
  const floor = storeys.find((storey) => storey.id === room)?.floor ?? 0;
  const eye: Point = { x: 0, y: 0, z: 0 };
  let distance = 0;
  while (distance < walkLength && railPoint(distance, eye).y < floor + roomGlance.above) distance += 0.05;
  const { before, after, peak, slow, low } = roomGlance;
  return { at: distance, toward: { x: 0, y: floor + low, z: 0 }, before, after, peak, slow };
});

const glances: readonly Glance[] = [...windowGlances, ...roomGlances].sort((a, b) => a.at - b.at);

/** Where the eye comes up level with the deck, so the clockwork stands at its height ahead. */
const deckLevel = (() => {
  const eye: Point = { x: 0, y: 0, z: 0 };
  let distance = walkLength;
  while (distance > 0 && railPoint(distance, eye).y > deck.top) distance -= 0.05;
  return distance;
})();
/** The clockwork's middle on the axis: its plates stand from the drum's foot (cableTop less the drum's height) up their height. */
const clockworkMiddle: Point = { x: 0, y: cableTop - clockwork.drum.height + clockwork.plateHeight / 2, z: 0 };
const lampFocus: Point = { x: lamp.focus[0], y: lamp.focus[1], z: lamp.focus[2] };
/** The look turns from the clockwork to the lamp while the eye rises from the deck to the focal plane outside the lens. */
const lampTurn = [walkLength - 0.3, passageAt(1)] as const;

/**
 * The pace: how long the eye takes over each metre of the rail, relative to a flight's. It starts from rest at the door
 * at an even acceleration over `start` metres (the time to cover s grows as √s), and goes slower through the passage
 * while the field of view widens, at each glance, by the clockwork and inside the lens (extra time per metre); story
 * positions follow from it over the rail's span, so the eye passes every key without stopping.
 */
const pace = { start: 2, passage: 1.5, clockwork: 2, lens: 3 } as const;

function slowness(distance: number): number {
  const walked = distance + doorApproach;
  let value = walked < pace.start ? 1 / Math.sqrt(Math.max(walked, 0.01) / pace.start) : 1;
  value += pace.passage * (1 - smoothstep(0, passageEnd, Math.abs(distance - passageEnd / 2)));
  for (const glance of glances) {
    const past = distance - glance.at;
    value += (glance.slow - 1) * (1 - smoothstep(1, 2, past < 0 ? -past : past - glance.after + 1));
  }
  value += pace.clockwork * smoothstep(deckLevel - 1, deckLevel, distance);
  return value + pace.lens * smoothstep(walkLength, passageAt(1), distance);
}

/** Story position → distance along the rail, from the pace, in keys every railStep metres (lib/track.ts monotone). */
const railStep = 0.25;
const railKeys: readonly Key[] = (() => {
  const distances: number[] = [];
  for (let distance = -doorApproach; distance < railEnd; distance += railStep) distances.push(distance);
  distances.push(railEnd);
  const times = distances.map((distance, k) => {
    const before = distances[k - 1];
    return before === undefined ? 0 : ((slowness(before) + slowness(distance)) / 2) * (distance - before);
  });
  let total = 0;
  const cumulative = times.map((time) => (total += time));
  return distances.map((distance, k): Key => [atDoor + ((railStop - atDoor) * (cumulative[k] ?? 0)) / total, distance]);
})();

/** The story position at which the eye reaches a distance along the rail. */
function railStory(distance: number): number {
  return sample(
    railKeys.map(([position, along]): Key => [along, position]),
    distance,
    "linear",
  );
}
/** The field of view widens while the eye passes through the door's passage. */
const railEntering = railStory(0);
const railInside = railStory(passageEnd);

const railScratch = { ahead: { x: 0, y: 0, z: 0 } };
/** The look as a heading (plan angle, atan2(z, x)) and an elevation, so it turns like a head, without roll. */
const view = { heading: 0, elevation: 0 };
/** Outside the door the rail looks down at it as the orbit does where it comes to rest, and levels out by the door's face. */
const doorDip = Math.atan2(doorLookDown, doorFace + doorApproach);

/** Turns the view toward the point `to` seen from `from` by `weight` of its heading's and its elevation's difference. */
function turnToward(from: Point, to: Point, weight: number): void {
  if (weight <= 0) return;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  view.heading += wrapHalf(Math.atan2(dz, dx) - view.heading) * weight;
  view.elevation += (Math.atan2(to.y - from.y, Math.hypot(dx, dz)) - view.elevation) * weight;
}

/** The rail's eye and look target at a distance along it, on a screen of this shape. */
function railAt(distance: number, shape: Shape, eye: Point, target: Point): void {
  const { ahead } = railScratch;
  railPoint(distance, eye);
  railPoint(distance + look.ahead, ahead);
  const run = Math.hypot(ahead.x - eye.x, ahead.z - eye.z);
  view.heading = Math.atan2(ahead.z - eye.z, ahead.x - eye.x);
  view.elevation = Math.atan2((ahead.y - eye.y) * look.pitch, run) - doorDip * (1 - smoothstep(-doorApproach, 0, distance));
  for (const glance of glances) {
    const past = distance - glance.at;
    turnToward(eye, glance.toward, glance.peak[shape] * (1 - smoothstep(0, past < 0 ? glance.before : glance.after, Math.abs(past))));
  }
  const toLamp = smoothstep(lampTurn[0], lampTurn[1], distance);
  turnToward(eye, clockworkMiddle, smoothstep(deckLevel - 0.6, deckLevel + 0.6, distance) * (1 - toLamp));
  turnToward(eye, lampFocus, toLamp);
  const level = Math.cos(view.elevation) * look.reach;
  target.x = eye.x + Math.cos(view.heading) * level;
  target.y = eye.y + Math.sin(view.elevation) * look.reach;
  target.z = eye.z + Math.sin(view.heading) * level;
}

/** The set curve (strong deceleration to a stop), as the arrivals use it. */
function setCurve(t: number): number {
  const rest = 1 - clamp01(t);
  return 1 - rest * rest * rest;
}

/** How much of the pose the rail gives: none outside the climb; at railStop the orbit takes over at the same pose (Night). */
function railWeight(position: number): number {
  if (position <= railBlend[0] || position >= railStop) return 0;
  if (position < railBlend[1]) return setCurve((position - railBlend[0]) / (railBlend[1] - railBlend[0]));
  return 1;
}

const roomVisits: readonly (readonly [room: StoreyId, from: number, to: number])[] = [
  ["store", storeIn, storeOut],
  ["kitchen", kitchenIn, kitchenOut],
  ["bedroom", bedroomIn, bedroomOut],
  ["sitting", sittingIn, sittingOut],
  ["watch", watchIn, watchOut],
];

/** A height track through Rooms: this far above each room's floor while the camera is with it, then the pull-back's value, held while the tower closes. */
function roomKeys(aboveFloor: number, pulledBack: number): Key[] {
  const keys: Key[] = roomVisits.flatMap(([room, from, to]): Key[] => {
    const floor = (storeys.find((storey) => storey.id === room)?.floor ?? 0) + aboveFloor;
    return [
      [from, floor],
      [to, floor],
    ];
  });
  keys.push([roomsAll, pulledBack], [towerClosed, pulledBack]);
  return keys;
}

/** Sampled smoothly, so the camera eases into and out of each swing. */
const azimuth: readonly Key[] = [
  [lowWaterIn, lowWaterAzimuth],
  [lowWaterOut, lowWaterAzimuth],
  [foundationFramed, -0.5],
  [foundationOut, -0.42],
  [coursesFramed, -0.8],
  [coursesClosing, -0.88],
  [coursesOut, -0.9],
  [shaftRising, 0.2],
  [shaftMiddle, 0],
  [shaftTop, -0.55],
  [shaftOut, -0.55],
  [roomsDescent, -0.55],
  [storeIn, -0.25],
  [storeOut, -0.3],
  [kitchenIn, -0.4],
  [kitchenOut, -0.45],
  [bedroomIn, -0.6],
  [bedroomOut, -0.65],
  [sittingIn, -0.7],
  [sittingOut, -0.72],
  [watchIn, -0.75],
  [watchOut, -0.78],
  [roomsAll, -0.9],
  [towerClosed, -0.9],
  [deckIn, -0.7],
  [corniceIn, -0.2],
  [railingIn, 0.55],
  [frameIn, lanternAzimuth],
  [domeIn, lanternAzimuth],
  [lanternShot, lanternAzimuth],
  [lanternAll, lanternAzimuth],
  [atDoor, doorAzimuth],
  [railBlend[1], doorAzimuth],
  [railStop, sectionAzimuth],
  [nightEnd, sectionAzimuth],
  [firstLightOut, sectionAzimuth],
];
const distance: readonly Key[] = [
  [lowWaterIn, 76],
  [lowWaterOut, 66],
  [foundationFramed, 34],
  [foundationOut, 31],
  [coursesFramed, 25],
  [coursesClosing, 24],
  [coursesOut, 24],
  [shaftRising, 26],
  [shaftMiddle, 28],
  [shaftTop, 32],
  [shaftOut, 34],
  [storeIn, 10.5],
  [storeOut, 10],
  [kitchenIn, 10.5],
  [kitchenOut, 10],
  [bedroomIn, 10.5],
  [bedroomOut, 10],
  [sittingIn, 10.5],
  [sittingOut, 10],
  [watchIn, 10.5],
  [watchOut, 10],
  [roomsAll, 27],
  [towerClosed, 27],
  [deckIn, 14],
  [corniceIn, 11],
  [railingIn, 11],
  [frameIn, 13.5],
  [domeIn, 14.5],
  [lanternShot, 14],
  [lensFrameIn, 13],
  [lensFrameOut, 12.5],
  [lanternAll, 21],
  [climbSwing, 24],
  [atDoor, doorFace + doorApproach],
  [railBlend[1], doorFace + doorApproach],
  // From railStop to nightStill the distance follows exitKeys (shotAt).
  [railStop, exitRadius],
  [nightStill, nightShot.distance],
];
const height: readonly Key[] = [
  [lowWaterIn, 9],
  [lowWaterOut, 9.5],
  [foundationFramed, 10.5],
  [foundationOut, 10.5],
  [coursesFramed, 16],
  [coursesClosing, 24.5],
  [coursesOut, 25],
  [shaftRising, 24],
  [shaftMiddle, 36],
  [shaftTop, 50],
  [shaftOut, 51],
  ...roomKeys(4.8, 46.5),
  [deckIn, 52.5],
  [corniceIn, 58],
  [railingIn, 58.5],
  [frameIn, 51],
  [domeIn, 50],
  [lanternShot, 48],
  [lensFrameIn, 48.2],
  [lensFrameOut, 48.5],
  [lanternAll, 48.8],
  [atDoor, doorEye],
  [railBlend[1], doorEye],
  [railStop, lamp.focus[1]],
  [nightDescent, lamp.focus[1]],
  [nightStill, nightShot.height],
  [nightEnd, nightShot.height],
  [firstLightFramed, firstLightShot.height],
  [firstLightOut, firstLightShot.height],
];
const targetY: readonly Key[] = [
  [lowWaterIn, 1.5],
  [lowWaterOut, 1.8],
  [foundationFramed, 2.6],
  [foundationOut, 3],
  [coursesFramed, 4.2],
  [coursesClosing, 10],
  [coursesOut, 10.6],
  [shaftRising, 13],
  [shaftMiddle, 24],
  [shaftTop, 37],
  [shaftOut, 37.5],
  ...roomKeys(1.1, 36),
  [deckIn, 44.5],
  [corniceIn, 45],
  [railingIn, 45.5],
  [frameIn, 46.5],
  [domeIn, 48],
  [lanternShot, 47.6],
  [lensFrameIn, 47.5],
  [lensFrameOut, 47.3],
  [lanternAll, 47.5],
  [atDoor, doorEye - doorLookDown],
  [railBlend[1], doorEye - doorLookDown],
  [railStop, lamp.focus[1]],
  [nightDescent, lamp.focus[1]],
  [nightStill, nightShot.height],
  [nightEnd, nightShot.height],
  [firstLightFramed, firstLightShot.height],
  [firstLightOut, firstLightShot.height],
];

const fov: PerShape = {
  wide: [
    [lowWaterOut, 40],
    [foundationFramed, 34],
    [foundationOut, 34],
    [coursesFramed, 38],
    [coursesOut, 38],
    [shaftOut, 38],
    [roomsAll, 38],
    [towerClosed, 38],
    [lanternAll, 38],
    [railEntering, 50],
    [railInside, 74],
    [ringsFilled, 74],
    [nightStill, 40],
    [nightEnd, 40],
    [firstLightOut, 40],
  ],
  portrait: [
    [lowWaterOut, 56],
    [foundationFramed, 50],
    [foundationOut, 50],
    [coursesFramed, 54],
    [coursesOut, 54],
    [shaftRising, 54],
    [shaftMiddle, 60],
    [shaftOut, 66],
    [storeIn, 52],
    [watchOut, 52],
    [roomsAll, 58],
    [towerClosed, 58],
    [deckIn, 58],
    [railingIn, 60],
    [frameIn, 62],
    [domeIn, 60],
    [lanternShot, 63],
    [lensFrameIn, 66],
    [lensFrameOut, 68],
    [lanternAll, 50],
    [railEntering, 62],
    [railInside, 90],
    [ringsFilled, 90],
    [nightStill, 47],
    [nightEnd, 47],
    [firstLightFramed, firstLightShot.portraitFov],
    [firstLightOut, firstLightShot.portraitFov],
  ],
};

const shiftX: PerShape = {
  wide: [
    [lowWaterOut, 0.24],
    [foundationFramed, 0.22],
    [coursesFramed, 0.2],
    [shaftOut, 0.2],
    [storeIn, 0.25],
    [watchOut, 0.25],
    [roomsAll, 0.2],
    [towerClosed, 0.2],
    [climbIn, 0.2],
    [climbCentred, 0],
    [ringsFilled, 0],
    [nightStill, 0.2],
  ],
  portrait: [[0, 0]],
};

const shiftY: PerShape = {
  wide: [
    [lowWaterOut, -0.1],
    [foundationFramed, -0.24],
    [foundationOut, -0.24],
    [coursesFramed, -0.15],
    [coursesOut, -0.15],
    [shaftRising, 0],
    [nightEnd, 0],
    [firstLightFramed, firstLightShot.wideShiftY],
    [firstLightOut, firstLightShot.wideShiftY],
  ],
  portrait: [
    [lowWaterOut, 0.1],
    [foundationFramed, 0.15],
    [foundationOut, 0.15],
    [coursesFramed, 0.2],
    [coursesOut, 0.2],
    [shaftRising, 0.2],
    [shaftMiddle, 0.27],
    [shaftOut, 0.31],
    [storeIn, 0.2],
    [watchOut, 0.2],
    [roomsAll, 0.17],
    [towerClosed, 0.17],
    [deckIn, 0.1],
    [railingIn, 0.06],
    [frameIn, 0.1],
    [domeIn, 0.17],
    [lanternShot, 0.15],
    [lensFrameIn, 0.14],
    [lensFrameOut, 0.13],
    [lanternAll, 0.14],
    [climbIn, 0.18],
    [climbCentred, 0],
    [ringsFilled, 0],
    [nightStill, 0.12],
    [nightEnd, 0.12],
    [firstLightFramed, firstLightShot.portraitShiftY],
    [firstLightOut, firstLightShot.portraitShiftY],
  ],
};

/**
 * The zoom on the weight in First light (docs/ART_DIRECTION.md, Scene and rendering, First light; PROMPT.md §3.5): the
 * eye stays where First light's tracks put it, looking level, and the clockwork's winding sets the field of view and the
 * lens shift. A frame is the span of heights it shows on the tower's axis on the shape's reference screen, placed in
 * zoomBand: the whole height on wide screens, on portrait the band above the text. Run down it holds the entrance
 * storey with the weight at the tube's foot; to a third it follows the weight up and widens until the lantern is in
 * frame as the lamp lights (monotone, stopping there); it holds that middle frame to 85 % and from there widens
 * smoothly back to the whole tower, the frame the tracks give, by full. Chosen by the owner after phase 6a, step 7a.
 */
type Band = readonly [low: number, high: number];
const zoomBand: Readonly<Record<Shape, Band>> = { wide: [-1, 1], portrait: [-0.1, 0.86] };
const zoomFrames: Readonly<Record<Shape, readonly (readonly [winding: number, low: number, high: number])[]>> = {
  wide: [
    [0, 8.46, 20.96],
    [15, 10.1, 28.1],
    [30, 14.8, 49.8],
    [clockworkStages.lamp, 15.6, 54.6],
  ],
  portrait: [
    [0, 9.3, 17.8],
    [15, 12.5, 25],
    [30, 17.5, 48.5],
    [clockworkStages.lamp, 19.5, 54],
  ],
};
const zoomLow: PerShape = {
  wide: zoomFrames.wide.map(([w, low]): Key => [w, low]),
  portrait: zoomFrames.portrait.map(([w, low]): Key => [w, low]),
};
const zoomHigh: PerShape = {
  wide: zoomFrames.wide.map(([w, , high]): Key => [w, high]),
  portrait: zoomFrames.portrait.map(([w, , high]): Key => [w, high]),
};
/** A frame as the height on the axis at the view's centre and the half-height it shows there, metres. */
type Frame = { centre: number; half: number };
const trackFrame: Frame = { centre: 0, half: 0 };
const zoomedFrame: Frame = { centre: 0, half: 0 };

/** The zoomed frame at this winding on the shape's reference screen, held from a third (it widens by lib/build.ts zoomShare). */
function zoomedAt(shape: Shape, wound: number, out: Frame): Frame {
  const low = sample(zoomLow[shape], wound, "monotone");
  const high = sample(zoomHigh[shape], wound, "monotone");
  const [bandLow, bandHigh] = zoomBand[shape];
  out.half = (high - low) / (bandHigh - bandLow);
  out.centre = low - bandLow * out.half;
  return out;
}

/**
 * Sets the shot's field of view and vertical lens shift to the zoom at this story position and winding. Over the eye's
 * rise (Night's end to crankEnabled) the frame comes in from the tracks' frame to the zoomed one, its scale changing
 * evenly (the half-height blended geometrically on smoothstep), so the crank answers with the weight large; from there
 * the winding alone moves it. Narrower screens than the shape's reference keep the frame's heights and gain width:
 * the half-height widens by the hold about the frame's centre, where the tracks keep the shift (about the eye's
 * height), and the anchor moves between them with the zoom's share, so the whole tower's frame stays the tracks'.
 */
function zoomOnWeight(shot: Shot, position: number, aspect: number, wound: number): void {
  const shape = shapeOf(aspect);
  const eye = shot.height;
  const distance = shot.distance;
  trackFrame.half = distance * Math.tan((sample(fov[shape], position) * Math.PI) / 360);
  trackFrame.centre = eye - 2 * shot.shiftY * trackFrame.half;
  const zoomed = zoomedAt(shape, wound, zoomedFrame);
  const rise = smoothstep(nightEnd, firstLightFramed, position);
  const ratio = zoomed.half / trackFrame.half;
  const comeIn = Math.abs(1 - ratio) < 1e-9 ? rise : (1 - ratio ** rise) / (1 - ratio);
  const share = comeIn * zoomShare(wound);
  const half = trackFrame.half + (zoomed.half - trackFrame.half) * share;
  const centre = trackFrame.centre + (zoomed.centre - trackFrame.centre) * share;
  const hold = Math.max(1, referenceAspect[shape] / aspect);
  const anchor = eye + (centre - eye) * share;
  const heldHalf = half * hold;
  const heldCentre = anchor - ((anchor - centre) / half) * heldHalf;
  shot.fov = (Math.atan(heldHalf / distance) * 360) / Math.PI;
  shot.shiftY = (eye - heldCentre) / (2 * heldHalf);
}

/** A field of view set on the shape's reference screen, widened on a narrower one so it keeps the frame's width. */
function heldFov(degrees: number, shape: Shape, aspect: number): number {
  const hold = Math.max(1, referenceAspect[shape] / aspect);
  return (Math.atan(Math.tan((degrees * Math.PI) / 360) * hold) * 360) / Math.PI;
}

/** Fills `out` with the orbit's shot at this story position on a screen of this width / height. */
function shotAt(position: number, aspect: number, out: Shot): Shot {
  const shape = shapeOf(aspect);
  out.azimuth = sample(azimuth, position);
  out.distance = position >= railStop && position <= nightStill ? exitDistance(position) : sample(distance, position);
  out.height = sample(height, position);
  out.targetY = sample(targetY, position);
  out.fov = heldFov(sample(fov[shape], position), shape, aspect);
  out.shiftX = sample(shiftX[shape], position);
  out.shiftY = sample(shiftY[shape], position);
  return out;
}

/**
 * The keeper's hand lamp (scene/handLamp.ts): it is lit as the eye comes up to the door, so the door reads, and carried up
 * into the lens, and goes out once the eye has backed out through the bullseye's glass, while nothing in view takes its
 * light (lampOut), so its going out is not seen. Its intensity in candela and its reach
 * in metres.
 */
const handLamp = { candela: 9.5, reach: 13 } as const;
const handLampKeys: readonly Key[] = [
  [at("climb", 0.06), 0],
  [at("climb", 0.1), 1],
  // Among the clockwork's and the lens's brass it burns lower, or the front plate glares white.
  [at("climb", 0.79), 1],
  [at("climb", 0.83), 0.45],
  [exitGlass, 0.45],
  [lampOut, 0],
];

export type HandLamp = { intensity: number; reach: number; fill: number };

export function createHandLamp(): HandLamp {
  return { intensity: 0, reach: 0, fill: 0 };
}

/** Fills `out` with the hand lamp's intensity and reach at this story position; both 0 outside the climb. */
export function handLampAt(position: number, out: HandLamp): HandLamp {
  const lit = sample(handLampKeys, position);
  out.intensity = handLamp.candela * lit;
  out.reach = lit > 0 ? handLamp.reach : 0;
  out.fill = 1 - smoothstep(at("climb", 0.79), at("climb", 0.83), position);
  return out;
}

export type Point = { x: number; y: number; z: number };

/**
 * The camera at a story position: where it stands, the point it looks at with the world's up, its roll about that line
 * (radians, its top leaning right; 0 everywhere but aboard the ship), its vertical field of view in degrees for this
 * screen, and its lens shift (where the view's centre lands, as a fraction of the viewport from its centre, x right, y up).
 */
export type Pose = { eye: Point; target: Point; roll: number; fov: number; shiftX: number; shiftY: number };

export function createPose(): Pose {
  return { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, roll: 0, fov: 0, shiftX: 0, shiftY: 0 };
}

/** How the camera frames a shot on the shape's reference screen: its vertical field of view in degrees and its lens shift. */
type Framing = { readonly fov: number; readonly shiftX: number; readonly shiftY: number };

/**
 * Landfall (chapter 10): the visitor stands at the ship's port rail (lib/lighthouse/ship.ts), 4 km from the tower, and
 * looks along the horizon at the three lights. The eye is fixed to the deck; the look takes only a share of the ship's
 * pitch and roll, as a standing person's does, so the rail moves against the horizon and the horizon hardly in the frame.
 */
const railShot: Readonly<Record<Shape, Framing>> = {
  wide: { fov: 40, shiftX: 0.1, shiftY: 0.12 },
  portrait: { fov: 66, shiftX: 0, shiftY: 0.16 },
};
const lookShare = 0.4;

/**
 * Holdfast (chapter 11): the tower centred above the text on both screen shapes, seen from low over the water, looking
 * level so its verticals stay upright. The eye stands 14.9 m above datum, 9.5 m over still water at high tide: over every
 * crest the storm can raise (lib/lighthouse/sea.ts). From where the way back ends (lib/beats.ts thresholds.tower) it
 * draws in slowly through the storm and backs off as the storm passes, to the last frame, held to the chapter's end;
 * it never shakes, so what moves is the sea.
 */
const holdfastShot: Framing = { fov: 43, shiftX: 0, shiftY: -0.01 };
const holdfastEye = 14.9;
const holdfastDistance: readonly Key[] = [
  [thresholds.tower, 110],
  [storm.passes[0], 104],
  [thresholds.calm, 120],
];
/** How far the eye has swung round the tower from the ship's bearing, the look turning right (radians). */
const holdfastSwing: readonly Key[] = [
  [thresholds.tower, (34 * Math.PI) / 180],
  [storm.passes[0], (36 * Math.PI) / 180],
];

/**
 * The crossing between the lit tower and the ship's rail (docs/ART_DIRECTION.md, Scene and rendering, Landfall): from
 * First light's last frame the camera backs away over the sea, looking level at the tower, until it stands at the rail
 * (lib/beats.ts thresholds.aboard). After the ship's turn it goes back low over the swell and swings on to the right
 * round the tower, so the two other lights leave the frame over its left edge, to Holdfast's storm (holdfastShot). The eye
 * moves at an even rate for what it leaves and for what it reaches: the logarithm of its distance from the tower over
 * its distance from the rail (and `near`, the scale of what stands round it there) runs from end to end on one curve
 * (crossingWay), so the tower shrinks and the ship closes in evenly though 4 km lie between.
 */
const crossing = {
  distance: nightShot.distance,
  near: 3,
  /**
   * The share of the way at which the eye is this many metres short of the rail, so the last third of the scroll brings it
   * in over the ship, whose bow comes into the frame about 8 m out.
   */
  boarding: { from: 0.68, metres: 13 },
  /**
   * By this share of the way out the eye has swung round the tower to the ship's bearing, about 160 m short of her,
   * so it comes in along one line over the port bow, clear of the jackstaff; by `framed` the look and the frame are the
   * rail's, on the way back too.
   */
  swung: 0.5,
  framed: 0.6,
  /** The eye comes down from the focal plane's height with the logarithm of its distance from the rail over this, metres. */
  descent: 20,
  /** From this far to this near, in metres, the eye takes the ship's own motion, so it passes over her rail as she moves. */
  rides: [80, 15],
  /** Over these metres it takes the way she has made since the visitor's right answer (store.ship.ahead). */
  carries: [400, 15],
  /**
   * The way back: this many metres off the rail the eye has risen to Holdfast's height, on a curve that nowhere passes
   * her bow lower than the way in, and it swings round the tower between these shares of the way.
   */
  back: { risen: 90, swings: [0.42, 0.95] },
} as const;
/** The logarithm above, this many metres short of the rail. */
const crossingLog = (left: number) => Math.log((shipStation.distance - left) / (left + crossing.near));
/** Its curve over a way (0 at the tower, this many metres from its axis, 1 at the rail), from rest to rest. */
const crossingWay = (fromTower: number): readonly Key[] => [
  [0, crossingLog(shipStation.distance - fromTower)],
  [crossing.boarding.from, crossingLog(crossing.boarding.metres)],
  [1, crossingLog(0)],
];
const crossingWayOut = crossingWay(crossing.distance);
const crossingWayBack = crossingWay(sample(holdfastDistance, thresholds.tower));
/** Screen heights of scroll the way out takes; the way back takes wayBackScreens. */
const crossingOut = screensBetween(firstLightOut, thresholds.aboard[0]);

/** How far the camera is from the tower toward the ship's rail, 0 to 1, evenly in screen heights of scroll out and back. */
function crossingAt(position: number): number {
  if (position < thresholds.aboard[0]) return clamp01(screensBetween(firstLightOut, position) / crossingOut);
  if (position < thresholds.aboard[1]) return 1;
  return clamp01(1 - screensBetween(thresholds.aboard[1], position) / wayBackScreens);
}

/** The eye's distance from the tower's axis on the crossing, `way` of it toward the rail (crossingAt), and through Holdfast. */
function crossingDistance(position: number, way: number): number {
  if (position >= thresholds.tower) return sample(holdfastDistance, position);
  const along = sample(position >= thresholds.aboard[1] ? crossingWayBack : crossingWayOut, way, "monotone");
  return (shipStation.distance + crossing.near) / (1 + Math.exp(-along));
}

const shipLook: Point = { x: 0, y: 0, z: 0 };
const shipUp: Point = { x: 0, y: 0, z: 0 };
const shipLies: Point = { x: 0, y: 0, z: 0 };
const riding: ShipAttitude = { ahead: 0, heading: 0, heave: 0, pitch: 0, roll: 0 };

/**
 * Fills `out` with the camera on the crossing, at the rail and through Holdfast, from `shot`, the frame First light's
 * tracks end on.
 */
function crossingPose(position: number, aspect: number, out: Pose, shot: Shot, ship: ShipAttitude): Pose {
  const shape = shapeOf(aspect);
  const way = crossingAt(position);
  const back = position >= thresholds.aboard[1];
  const framed = smoothstep(0, crossing.framed, way);

  const distance = crossingDistance(position, way);
  const left = Math.max(shipStation.distance - distance, 0);
  const orbit = back
    ? -shipStation.toTower - sample(holdfastSwing, position) * smoothstep(crossing.back.swings[0], crossing.back.swings[1], 1 - way)
    : lerp(shot.azimuth, -shipStation.toTower, smoothstep(0, crossing.swung, way));
  const still = tideHeight(tide(position));
  const over = back
    ? setCurve(left / crossing.back.risen)
    : Math.log(1 + left / crossing.descent) / Math.log(1 + (shipStation.distance - crossing.distance) / crossing.descent);
  out.eye.x = Math.sin(orbit) * distance;
  out.eye.y = lerp(still + shipEye.y, back ? holdfastEye : shot.height, over);
  out.eye.z = Math.cos(orbit) * distance;

  // Near the ship the eye moves as a point of hers would: her motion where the eye stands in her own frame.
  const rides = smoothstep(crossing.rides[0], crossing.rides[1], left);
  riding.heading = ship.heading;
  riding.heave = ship.heave * rides;
  riding.pitch = ship.pitch * rides;
  riding.roll = ship.roll * rides;
  if (rides > 0) {
    const along = shipStation.toTower - ship.heading;
    const x = shipEye.x + Math.sin(along) * left;
    const y = out.eye.y - still;
    const z = shipEye.z - Math.cos(along) * left;
    shipPoint(x, y, z, riding, still, shipLies);
    out.eye.x += shipLies.x - (shipStation.x + Math.sin(shipStation.toTower) * left);
    out.eye.y = shipLies.y;
    out.eye.z += shipLies.z - (shipStation.z - Math.cos(shipStation.toTower) * left);
  }

  // The way she has made carries the eye along, let go over a longer stretch, so the eye never falls back over her bow.
  const carried = ship.ahead * smoothstep(crossing.carries[0], crossing.carries[1], left);
  out.eye.x += carried * Math.sin(ship.heading);
  out.eye.z -= carried * Math.cos(ship.heading);

  // The look: at the tower, turned to the rail's look as she lies now, by a share of her pitch and roll.
  const railLook = ship.heading + shipCourse.look - shipCourse.heading;
  const aside = -orbit + (railLook - shipStation.toTower) * framed - ship.heading;
  shipTurned(Math.sin(aside), 0, -Math.cos(aside), riding, lookShare, shipLook);
  shipTurned(0, 1, 0, riding, lookShare, shipUp);
  out.target.x = out.eye.x + shipLook.x;
  out.target.y = out.eye.y + shipLook.y;
  out.target.z = out.eye.z + shipLook.z;
  out.roll = Math.asin((shipUp.z * shipLook.x - shipUp.x * shipLook.z) / Math.hypot(shipLook.x, shipLook.z));

  const rail = railShot[shape];
  out.fov = heldFov(lerp(back ? holdfastShot.fov : sample(fov[shape], position), rail.fov, framed), shape, aspect);
  out.shiftX = lerp(back ? holdfastShot.shiftX : shot.shiftX, rail.shiftX, framed);
  out.shiftY = lerp(back ? holdfastShot.shiftY : shot.shiftY, rail.shiftY, framed);
  return out;
}

const orbitShot: Shot = { azimuth: 0, distance: 0, height: 0, targetY: 0, fov: 0, shiftX: 0, shiftY: 0 };
const railEye: Point = { x: 0, y: 0, z: 0 };
const railTarget: Point = { x: 0, y: 0, z: 0 };

/**
 * Fills `out` with the camera at this story position on a screen of this width / height: the orbit, and through the
 * climb the rail, their positions and look targets blended (never their angles); in First light the clockwork's
 * winding (0 to 100, scene/clockwork.ts clockworkWound) zooms it on the weight (zoomOnWeight); from First light's end it
 * crosses to the ship's rail, as she lies now (store.ship), and back to Holdfast's storm (crossingPose). The Director and every script that
 * poses the camera use this, so the blend and the zoom exist once; it allocates nothing.
 */
export function poseAt(position: number, aspect: number, out: Pose, wound: number, ship: ShipAttitude): Pose {
  const shot = shotAt(position, aspect, orbitShot);
  if (position >= firstLightOut) return crossingPose(position, aspect, out, shot, ship);
  if (position > nightEnd) zoomOnWeight(shot, position, aspect, wound);
  out.roll = 0;
  out.fov = shot.fov;
  out.shiftX = shot.shiftX;
  out.shiftY = shot.shiftY;
  out.eye.x = Math.sin(shot.azimuth) * shot.distance;
  out.eye.y = shot.height;
  out.eye.z = Math.cos(shot.azimuth) * shot.distance;
  out.target.x = 0;
  out.target.y = shot.targetY;
  out.target.z = 0;
  const weight = railWeight(position);
  if (weight <= 0) return out;
  railAt(sample(railKeys, position, "monotone"), shapeOf(aspect), railEye, railTarget);
  out.eye.x += (railEye.x - out.eye.x) * weight;
  out.eye.y += (railEye.y - out.eye.y) * weight;
  out.eye.z += (railEye.z - out.eye.z) * weight;
  out.target.x += (railTarget.x - out.target.x) * weight;
  out.target.y += (railTarget.y - out.target.y) * weight;
  out.target.z += (railTarget.z - out.target.z) * weight;
  return out;
}

/**
 * Holdfast's storm (docs/ART_DIRECTION.md, Signature moments 7), each part from 0 to 1 and exactly 0 before storm.closes
 * and from the calm on (lib/beats.ts storm), a pure function of the story, so it passes backwards on scrolling back: the
 * sky (the low deck, the fog, the dimmed moon) closes first and the rain falls from it, then the sea rises. Its foam
 * comes only as the eye nears the tower, by distance: farther out the eye covers up to 130 m a frame in the page's own
 * scroll from the ship, and any strong pattern under it would flicker. As it passes the rain ends first, the foam goes,
 * the deck opens and the swell falls to the end.
 */
const stormTracks = {
  sky: [
    [storm.closes[0], 0],
    [storm.closes[1], 1],
    [holdfastAt(0.5), 1],
    [holdfastAt(0.67), 0],
  ],
  rain: [
    [holdfastAt(0.08), 0],
    [storm.closes[1], 1],
    [storm.passes[0], 1],
    [holdfastAt(0.57), 0],
  ],
  sea: [
    [storm.rises[0], 0],
    [storm.rises[1], 1],
    [storm.passes[0], 1],
    [storm.passes[1], 0],
  ],
  /** The foam's passing alone; its coming is foamNear. */
  foam: [
    [storm.passes[0], 1],
    [holdfastAt(0.62), 0],
  ],
} as const satisfies Record<string, readonly Key[]>;
/** The eye's distance from the tower, in metres, over which the storm's foam comes. */
const foamNear = [400, 150] as const;

/**
 * How far the closed deck alone dims the moon's light; the rest goes as the sea rises, or the swell under the deck, dark
 * without the storm's white water, would turn black.
 */
const dimmedBySky = 0.3;

export type Storm = { sky: number; dimmed: number; sea: number; foam: number; rain: number };

export function createStorm(): Storm {
  return { sky: 0, dimmed: 0, sea: 0, foam: 0, rain: 0 };
}

/** Fills `out` with the storm at this story position. */
export function stormAt(position: number, out: Storm): Storm {
  out.sky = sample(stormTracks.sky, position);
  out.rain = sample(stormTracks.rain, position);
  out.sea = sample(stormTracks.sea, position);
  out.dimmed = out.sky * lerp(dimmedBySky, 1, out.sea);
  const near = position < storm.closes[0] ? 0 : smoothstep(foamNear[0], foamNear[1], crossingDistance(position, crossingAt(position)));
  out.foam = near * sample(stormTracks.foam, position);
  return out;
}

/**
 * 1 where the beams are seen from Holdfast's camera, low before the tower (scene/lantern/beams.ts beamLook.below), 0 before
 * it. It turns while the eye is still kilometres off, where no beam shows (beamLook.far), so the change is unseen.
 */
export function beamsFromBelow(position: number): number {
  return position > storm.closes[0] ? 1 : 0;
}

/** Seconds the storm's own time runs on with a screen height of scroll from Holdfast's start. */
const stormScrollSeconds = 5;

/**
 * The time the storm lives on, its deck, waves and rain: the scene clock, run on by the scroll and back on scrolling back.
 * With a frozen clock only the scroll's part changes, and with reduced motion (`still`) nothing else is left, so a still
 * is reproducible. Its waves take it shifted, so that a great one breaks as the visitor arrives (scene/storm/waves.ts
 * waveTime). The light's rhythm stays on the clock alone (lib/light.ts).
 */
export function stormTime(position: number, clock: number, still: boolean): number {
  return (still ? 0 : clock) + stormScrollSeconds * screensBetween(at("holdfast", 0), position);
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

/**
 * Local east, north and up components of a body in the sky at an hour angle in radians (west of the meridian
 * positive) and a declination.
 */
function skyLocal(hourAngle: number, bodyDeclination: number): readonly [east: number, north: number, up: number] {
  return [
    -Math.cos(bodyDeclination) * Math.sin(hourAngle),
    Math.sin(bodyDeclination) * Math.cos(latitude) - Math.cos(bodyDeclination) * Math.cos(hourAngle) * Math.sin(latitude),
    Math.sin(bodyDeclination) * Math.sin(latitude) + Math.cos(bodyDeclination) * Math.cos(hourAngle) * Math.cos(latitude),
  ];
}

/** Compass bearings are clockwise from north (−z); the camera at orbit azimuth a looks along bearing −a. */
const sunsetHourAngle = Math.acos(-Math.tan(latitude) * Math.tan(declination));
const [sunsetEast, sunsetNorth] = skyLocal(sunsetHourAngle, declination);
const compassTurn = -lanternAzimuth + sunsetRightOfTower - Math.atan2(sunsetEast, sunsetNorth);

/** The sun's hour angle in radians at this time of day in hours. */
const sunHourAngle = (hours: number) => ((hours - solarNoon) * Math.PI) / 12;

/** A body's local components as a unit vector in the scene, the compass turned. */
function skyVector([east, north, up]: readonly [number, number, number], out: Vector3): Vector3 {
  const bearing = Math.atan2(east, north) + compassTurn;
  const horizontal = Math.hypot(east, north);
  return out.set(Math.sin(bearing) * horizontal, up, -Math.cos(bearing) * horizontal).normalize();
}

/** Unit vector toward the sun at this time of day in hours (lib/beats.ts timeOfDay). */
export function sunDirection(hours: number, out: Vector3): Vector3 {
  return skyVector(skyLocal(sunHourAngle(hours), declination), out);
}

/**
 * The moon over the same site (docs/ART_DIRECTION.md, Sky, Light): a waxing gibbous moon, its declination and the
 * hours its hour angle trails the sun's chosen so that at Night's key state it stands behind the camera's right, about
 * 30° up and 115° from the view (lighting the cut face obliquely, out of frame with its glitter; the owner's choice),
 * rising and moving south as the night goes on.
 */
const moonDeclination = (24 * Math.PI) / 180;
const moonLag = (13.8 * Math.PI) / 12;

/**
 * The one light turns from the sun to the moon at railStop, while the eye stands inside the lens at the climb's end,
 * long after the sun's own light has gone (scene/sky/atmosphere.ts), so the switch is unseen; the moon's share of the
 * light rises from nothing there while the eye backs out through the central bullseye and is whole once it is over the
 * railing, so the climb keeps the dusk and the hand lamp and the tower comes into view moonlit.
 */
const moonlightKeys: readonly Key[] = [
  [railStop, 0],
  [exitRailing, 1],
];
/** The sun's elevation in degrees where the light turns to the moon. */
export const moonlightFrom = (Math.asin(skyLocal(sunHourAngle(timeOfDay(railStop)), declination)[2]) * 180) / Math.PI;

/** The stars come out as the sun goes down from `from` to `full` degrees of elevation. */
const stars = { from: -7, full: -15 } as const;

export type Moon = {
  /** Unit vector toward the moon. */
  direction: Vector3;
  /** Its share of the light, 0 until the switch from the sun. */
  light: number;
  /** How far the stars have come out, 0 to 1. */
  stars: number;
};

/** Fills `out` with the moon and the stars at this story position. */
export function moonAt(position: number, out: Moon): Moon {
  const hourAngle = sunHourAngle(timeOfDay(position));
  const sunElevation = (Math.asin(skyLocal(hourAngle, declination)[2]) * 180) / Math.PI;
  skyVector(skyLocal(hourAngle - moonLag, moonDeclination), out.direction);
  out.light = position <= railStop ? 0 : sample(moonlightKeys, position);
  out.stars = smoothstep(stars.from, stars.full, sunElevation);
  return out;
}

/** Height fog: density at the sea (per metre) and height scale (metres). Dense at dawn, thinning as the tide falls. */
const fogDensity: readonly Key[] = [
  [0, 0.012],
  [at("low-water", 0.35), 0.0065],
  [at("low-water", 0.75), 0.0014],
  [at("foundation", 0.6), 0.0009],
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

/**
 * What the storm adds to the fog: three times as dense at the sea, so the beams stand out in it and the horizon goes,
 * and lying so much lower that no more of it hangs before the deck and the moon than on a clear night.
 */
const stormFog = { density: 0.0012, height: -310 } as const;

export type Air = { fogDensity: number; fogHeight: number; glow: number; cloudCover: number };

export function createAir(): Air {
  return { fogDensity: 0, fogHeight: 0, glow: 0, cloudCover: 0 };
}

/** Fills `out` with the air at this story position. */
export function airAt(position: number, out: Air): Air {
  const closed = sample(stormTracks.sky, position);
  out.fogDensity = sample(fogDensity, position) + stormFog.density * closed;
  out.fogHeight = sample(fogHeight, position) + stormFog.height * closed;
  out.glow = sample(glow, position);
  out.cloudCover = sample(cloudCover, position);
  return out;
}

/**
 * How soft the sea and the sky are drawn behind a near part (0 to 1; docs/ART_DIRECTION.md, Sea): from the camera's
 * way in to the rooms until they are furnished, and from the deck's slabs to the finished lens. It comes and goes with
 * the camera's own moves, each over about half a screen height of scroll, and is exactly 0 elsewhere, the key states
 * included.
 */
const softness: readonly Key[] = [
  [at("rooms", 0), 0],
  [storeIn, 1],
  [watchIn, 1],
  [roomsAll, 0],
  [at("lantern", 0), 0],
  [corniceIn, 1],
  [lensFrameOut, 1],
  [lanternAll, 0],
];

export function softnessAt(position: number): number {
  return sample(softness, position);
}

/**
 * Rock the tide has left dries from the top down: the wet line trails the falling water at the drying rate, in
 * metres per story unit, so the highest rock dries first and a returning tide wets it again. In the dawn fog the
 * rock hardly dries; it dries at the day's rate once the fog has lifted.
 */
const dryingRate: readonly Key[] = [
  [at("low-water", 0.7), 0.5],
  [at("foundation", 0.2), 2.2],
];
/** How far back the wet line looks, in story units, sampled in this many steps. */
const dryingWindow = 2.5;
const dryingSteps = 96;

/**
 * The bloom's threshold in radiance (scene/Post.tsx), measured in the chain's expanded buffer: by day the fog is under
 * 0.8 and the sunlit stone about 2, the sun and its glitter on the sea from about 4 to several hundred; by night the
 * moonlit foam is under 0.45, the dome's moon highlight about 0.65 and the lit lens's core about 1.1 (it displays as
 * lamp). So by day only the sun and its glints bloom and by night only the light, the beams and the flash; as the page
 * turns to night it falls geometrically, while nothing in the frame comes near either (the sunset and the dusk under
 * 0.3).
 */
export const bloomLevels = { day: 4, night: 0.8 } as const;

export function bloomThreshold(position: number): number {
  return bloomLevels.day * Math.pow(bloomLevels.night / bloomLevels.day, nightMix(timeOfDay(position)));
}

/**
 * Height (metres above datum) below which the rock is still wet from the tide at this story position, counting only
 * the tide after `since` (a face cut then was dry inside the rock before).
 */
export function wetLine(position: number, since = -Infinity): number {
  const step = dryingWindow / dryingSteps;
  let line = tideHeight(tide(position));
  let dried = 0;
  for (let i = 1; i <= dryingSteps; i += 1) {
    const then = position - i * step;
    if (then < since) break;
    dried += sample(dryingRate, then + step / 2) * step;
    line = Math.max(line, tideHeight(tide(then)) - dried);
  }
  return line;
}

/**
 * The storm's rain and spray wet the whole tower, and it stays wet to the story's end, so it shines in the calm. The
 * height (metres above datum) they have wetted it to: it passes the finial while the eye is still more than 600 m off,
 * where its rise is not seen, and before it the tide's wet line stands above it.
 */
const rainWetTo = 56;
const rainWet: readonly Key[] = [
  [holdfastAt(0.08), 0],
  [holdfastAt(0.2), rainWetTo],
];

export function rainLine(position: number): number {
  return sample(rainWet, position);
}

/** How wet the rain has made the tower, 0 to 1, for the glints of the water running off it (scene/reef/rock.ts). */
export function rainWetness(position: number): number {
  return rainLine(position) / rainWetTo;
}

/**
 * The section opens in Foundation while the camera comes round: the plane enters the reef from the camera's side and
 * slides to the axis, cutting away the near half as it goes (lib/lighthouse/tower.ts sectionAzimuth). Its offset from
 * the axis toward the camera's side, in metres: from beyond the reef (sectionAway: the reef's rock above −5 m reaches
 * at most 28.2 m from the axis along the section's normal) to 0. Once the tower has closed (sectionClosed) the plane
 * stands beyond the reef again, so nothing depends on the dissolve while the tower is whole; it is back at the axis from
 * sectionReopen on, and beyond the reef again once First light's closing is whole (towerSweep).
 */
export const sectionOpen = at("foundation", 0.22);
const sectionAway = 34;
const sectionOffsetKeys: readonly Key[] = [
  [at("foundation", 0.06), sectionAway],
  [sectionOpen, 0],
];

export function sectionOffset(position: number): number {
  if (position >= towerSweep[1]) return sectionAway;
  if (position >= sectionReopen) return 0;
  return position >= towerClosing[1] ? sectionAway : sample(sectionOffsetKeys, position);
}

/**
 * The tower closes at the end of Rooms (docs/ART_DIRECTION.md, Chapters, the section): the share of the cut-away half
 * (its masonry, iron, floors and furniture, the reef and the sea's hold over it) shown by the section's dissolve
 * (scene/section.ts), rising evenly (flat) over lib/beats.ts towerClosing while the camera holds Rooms' pull-back, so
 * scrolling back fades the half out again. It stays 1 through the climb and is 0 again from sectionReopen on, set at once
 * while nothing in view depends on it. After First light's climax the tower closes again in view by the same dissolve,
 * evenly over lib/beats.ts towerSweep (the chapter's last screen height, the camera holding the whole tower), so Landfall and Holdfast show the whole, lit tower and scrolling back opens the section again.
 */
export function sectionClosed(position: number): number {
  if (position >= sectionReopen) return clamp01((position - towerSweep[0]) / (towerSweep[1] - towerSweep[0]));
  return clamp01((position - towerClosing[0]) / (towerClosing[1] - towerClosing[0]));
}

/**
 * The bed is cut once the section is open, before the first course is laid into it: from 0, nothing cut, to 1, the
 * cut down to the bed's floor. Smooth at both ends: the work starts and stops, it does not jump.
 */
export const bedCutEnd = at("foundation", 0.32);
const bedCutKeys: readonly Key[] = [
  [sectionOpen, 0],
  [bedCutEnd, 1],
];
if (bedCutEnd > (build.firstCourse.span[0] ?? 0)) throw new Error("the bed must be cut before the first course is laid");

export function bedCut(position: number): number {
  return sample(bedCutKeys, position);
}

/**
 * Over the top (chapter 6) the crane rests over the work, its hook over the axis: once the deck and the cornice are
 * laid its jib climbs until the hook hangs clear of the finial, before the lantern's frame rises under it, and once the
 * dome is on it leaves by the same screen-door it came with, before the pedestal arrives (lib/beats.ts build.lantern).
 */
const craneClimbsOverTop = [at("lantern", 0.1), at("lantern", 0.2)] as const;
const craneLeaves = [at("lantern", 0.45), at("lantern", 0.5)] as const;

/**
 * The crane (scene/tower/crane.ts): it appears by the same screen-door as the stones while the section opens, so the
 * work and its tools arrive together. Its hook carries one outer stone of the kept half after another, each from the
 * moment it appears to the moment it is set, and needs at least travelShare of a stone's window to move from one to
 * the next; it rests over the work before and between the periods of laying, from restMargin either side of them.
 * Once the closing stone is set the hook lets go and rises over releaseSeconds of the scene clock. Over the top its jib
 * climbs over topClimb, and it leaves once the dome is on.
 */
export const crane = {
  shown: [
    [at("foundation", 0.03), 0],
    [at("foundation", 0.16), 1],
    [craneLeaves[0], 1],
    [craneLeaves[1], 0],
  ] satisfies readonly Key[],
  topClimb: craneClimbsOverTop,
  travelShare: 0.2,
  restMargin: 0.02,
  releaseSeconds: 1.4,
} as const;

/**
 * The closing stone's set, in seconds of the scene clock from the moment it drops into its seat (a visitor may set it
 * at a moment the story position cannot give): its glint dies away over this time constant, and its puff of dust
 * settles within dustSeconds.
 */
export const closingSet = { glintSeconds: 0.45, dustSeconds: 2.6 } as const;

/**
 * The lamp's flame on the scene clock (docs/ART_DIRECTION.md, Light and Motion language), in seconds from the moment
 * the winding crosses a third: it catches as a wick does, rising to full over catchSeconds on a decelerating curve
 * with two short flickers that settle (each a dip of its depth at its time, its width the dip's Gaussian width), then
 * holds; below a third it dies away over dieSeconds, exponentially with the time constant dieDecay, the curve moved
 * down so it reaches 0 at its end without a step.
 */
export const lampFlame = {
  catchSeconds: 1.5,
  flickers: [
    { at: 0.3, width: 0.07, depth: 0.7 },
    { at: 0.8, width: 0.06, depth: 0.4 },
  ],
  dieSeconds: 1,
  dieDecay: 0.22,
} as const;

/** The flame's level while it catches, 0 to 1, seconds after it caught. */
export function lampCatch(seconds: number): number {
  if (seconds >= lampFlame.catchSeconds) return 1;
  const u = clamp01(seconds / lampFlame.catchSeconds);
  const rise = 1 - (1 - u) ** 3;
  let dips = 0;
  for (const flicker of lampFlame.flickers) dips += flicker.depth * Math.exp(-(((seconds - flicker.at) / flicker.width) ** 2));
  return rise * Math.max(0, 1 - dips);
}

/** The share of its level the flame keeps while it dies away, 1 to 0, seconds after the winding fell below a third. */
export function lampDying(seconds: number): number {
  if (seconds >= lampFlame.dieSeconds) return 0;
  const end = Math.exp(-lampFlame.dieSeconds / lampFlame.dieDecay);
  return (Math.exp(-Math.max(0, seconds) / lampFlame.dieDecay) - end) / (1 - end);
}

/**
 * The climax's flash (docs/ART_DIRECTION.md, Signature moments 5) on the scene clock, seconds from the moment the
 * winding is full: whole at once, then dying away on the flash curve (lib/gsap.ts, given as `ease`, 0 to 1 over its
 * progress) over climax.decay seconds (lib/beats.ts, which First light's title shares); 0 before and after.
 */
export function flashLevel(seconds: number, ease: (progress: number) => number): number {
  if (!(seconds >= 0) || seconds >= climax.decay) return 0;
  return 1 - ease(seconds / climax.decay);
}

/**
 * The story positions from which the scene's parts can show, in the order they are made ready (partStages,
 * scene/Readiness.tsx). The sea, the sky and the reef show from the start.
 */
export const partNeeded = {
  foundation: at("foundation", 0),
  shaft: at("shaft", 0),
  rooms: at("rooms", 0),
  lantern: at("lantern", 0),
  light: at("first-light", 0),
  landfall: at("landfall", 0),
  storm: at("holdfast", 0),
} as const;

/**
 * What is made ready together: all that is needed up to each of these. The page opens on the first stage and on the heavy
 * programs of all (scene/programs.ts), so little is left to do for the next, the site's first 15 screen heights, and the
 * others are made ready while the visitor goes through them: only one who runs ahead meets a covered canvas.
 */
export const partStages: readonly number[] = [partNeeded.foundation, partNeeded.rooms, partNeeded.light, Infinity];

/**
 * The shaft's iron (scene/tower/ShaftIron.tsx) arrives like the stones, within its window from lib/build.ts: it shows
 * by the screen-door over the first share of the window while it drops the last few decimetres into place, stopping
 * on the set curve, and glints once as it is set (story units over which the glint dies away).
 */
export const ironArrival = { showShare: 0.3, drop: 0.35, glintDecay: 0.006 } as const;
