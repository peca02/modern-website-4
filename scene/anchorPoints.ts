import type { AnchorId } from "@/lib/beats";
import { stair, storeys, storeyOf, treads, type StoreyId, type Tread } from "@/lib/lighthouse/interior";
import { door, windows, type Opening } from "@/lib/lighthouse/openings";
import { lens, lensRings, lensSections, lanternParts, weight, weightHeight, type LensRing } from "@/lib/lighthouse/lantern";
import { items, type Item, type ItemKind, type Solid } from "@/lib/lighthouse/rooms";
import { bed, bore, courses, sectionAlong, sectionNormal, type Vec3 } from "@/lib/lighthouse/tower";

/**
 * The model points the labels follow (lib/beats.ts anchorIds), in world metres. Each stands where the cut keeps it in
 * view from its chapter's cameras: the bed at the corner of its floor and wall where the plane cuts it on the side
 * away from the text column, and the first course at the middle of its top, on the axis; in the shaft the door and a
 * window at the middle of their opening in the bore's face, a tread of the flight across the back wall at its open
 * edge, and the weight tube on the axis, inside its opened length; in the rooms a point on the top of a kept-half item
 * that neither the weight tube nor a wall hides from the Rooms camera (chosen by projection); in the lens the front of
 * the panel that faces the lantern shot, its bullseye and a catadioptric ring, just right of the mullion before them;
 * in The climb the clockwork's governor, on the middle of a ball (chosen by projection); in First light the clockwork's
 * weight on its middle at rest, which scene/Anchors.tsx raises with the winding as the weight rises.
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

/** The nth item of a kind in a storey; the kept half's come first in each storey's laying order. */
function roomItem(storey: StoreyId, kind: ItemKind, nth = 0): Item {
  const index = storeys.findIndex((s) => s.id === storey);
  const item = items.filter((candidate) => candidate.storey === index && candidate.kind === kind)[nth];
  if (!item) throw new Error(`the ${storey} storey has no ${kind} ${nth}`);
  return item;
}

function solidOf<K extends Solid["kind"]>(item: Item, index: number, kind: K): Extract<Solid, { kind: K }> {
  const solid = item.solids[index];
  const is = (candidate: Solid | undefined): candidate is Extract<Solid, { kind: K }> => candidate?.kind === kind;
  if (!is(solid)) throw new Error(`the ${item.kind}'s solid ${index} is not a ${kind}`);
  return solid;
}

/** A point on a box in its own axes, each from −1 to 1: along its yaw, up, and across. */
function onBox(box: Extract<Solid, { kind: "box" }>, along: number, up: number, across: number): Vec3 {
  const c = Math.cos(box.yaw);
  const s = Math.sin(box.yaw);
  const x = (along * box.size[0]) / 2;
  const z = (across * box.size[2]) / 2;
  return { x: box.centre[0] + x * c - z * s, y: box.centre[1] + (up * box.size[1]) / 2, z: box.centre[2] + x * s + z * c };
}

/** A point on a slab curved to the wall, each share from 0 to 1: out from the axis, along its arc, and up. */
function onSector(sector: Extract<Solid, { kind: "sector" }>, out: number, along: number, up: number): Vec3 {
  const radius = sector.radii[0] + out * (sector.radii[1] - sector.radii[0]);
  const angle = sector.angles[0] + along * (sector.angles[1] - sector.angles[0]);
  return polar(angle, radius, sector.heights[0] + up * (sector.heights[1] - sector.heights[0]));
}

/** The front of a cask's top: its rim toward the axis. */
function caskTop(item: Item): Vec3 {
  const body = solidOf(item, 0, "cylinder");
  const [x, y, z] = body.to;
  return polar(Math.atan2(z, x), Math.hypot(x, z) - body.radius, y);
}

/**
 * The store's second cask under the stair (the first passes behind the weight tube as the camera rises); the middle
 * of the range's hob at its front; the lower bunk's front rail near its end under the stair (the tube stands in front
 * of the bunks' middle); the top of the first armchair's back; the desk's top at its front, toward its left end.
 */
const roomPoints = {
  casks: caskTop(roomItem("store", "cask", 1)),
  range: onBox(solidOf(roomItem("kitchen", "range"), 1, "box"), -1, 1, 0),
  bunks: onSector(solidOf(roomItem("bedroom", "bunk"), 1, "sector"), 0, 0.1, 1),
  armchairs: onBox(solidOf(roomItem("sitting", "armchair"), 5, "box"), 0, 1, 0),
  desk: onBox(solidOf(roomItem("watch", "desk"), 0, "box"), -1, 1, -0.7),
};

/** The panel that faces the camera from the lantern shot (plan angle 38.6°). */
const facingPanel = lensSections[0];
if (!facingPanel) throw new Error("the lens has no first panel");

/**
 * A point on a front ring's outer face in the panel that faces the lantern shot, turned round the panel's axis from
 * straight up by `turn` toward smaller plan angles (the camera's right), clear of the lantern's mullion that stands
 * in front of the lens's axis from that shot: at the face's middle for a ring, at `share` of the cap's radius for the
 * bullseye.
 */
function ringFront(ring: LensRing, turn: number, share = 0.5): Vec3 {
  const front = ring.profile.filter(([x]) => x > lens.focalLength + 1e-9);
  let along = Math.max(...ring.profile.map(([x]) => x));
  let rho = 0;
  if (ring.zone === "bullseye") {
    // The cap runs from its rim (largest ρ) to the axis; find ρ between two of its points.
    rho = share * Math.max(...front.map(([, r]) => r));
    const cap = [...front].sort((a, b) => a[1] - b[1]);
    const upper = cap.findIndex(([, r]) => r >= rho);
    const [x1, r1] = cap[Math.max(upper, 1)] ?? [along, rho];
    const [x0, r0] = cap[Math.max(upper, 1) - 1] ?? [along, 0];
    along = x0 + ((x1 - x0) * (rho - r0)) / (r1 - r0);
  } else {
    const face = ring.profile.filter(([x]) => along - x < 1e-9).map(([, r]) => r);
    rho = (Math.min(...face) + Math.max(...face)) / 2;
  }
  const c = facingPanel.centre;
  const right = Math.sin(turn) * rho;
  return {
    x: Math.cos(c) * along + Math.sin(c) * right,
    y: lens.focus + Math.cos(turn) * rho,
    z: Math.sin(c) * along - Math.cos(c) * right,
  };
}

function lensRing(zone: LensRing["zone"], nth: number): LensRing {
  const ring = lensRings.filter((candidate) => candidate.zone === zone)[nth];
  if (!ring) throw new Error(`the lens has no ${zone} ring ${nth}`);
  return ring;
}

/**
 * The clockwork's governor ball that stands on the camera's right as the eye comes up through the deck's hatch, at its
 * middle, which projects inside the ball from any side; the front plate below it takes the hand lamp's highlight.
 */
const governorBall = lanternParts
  .find((part) => part.kind === "governor")
  ?.shapes.filter((shape) => shape.kind === "sphere")[1];
if (!governorBall) throw new Error("the clockwork has no governor ball");

export const anchorPoints: Readonly<Record<AnchorId, Readonly<Vec3>>> = {
  bed: { x: sectionAlong[0] * bed.radius, y: bed.floor, z: sectionAlong[1] * bed.radius },
  "first-course": { x: 0, y: firstCourse.top, z: 0 },
  door: openingPoint(door),
  stair: polar((backTread.front + backTread.back) / 2, stair.inner, backTread.top),
  "weight-tube": { x: 0, y: (store.floor + store.ceiling) / 2, z: 0 },
  windows: openingPoint(bedroomWindow),
  ...roomPoints,
  bullseye: ringFront(lensRing("bullseye", 0), Math.PI / 2, 0.55),
  "prism-ring": ringFront(lensRing("catadioptric", 2), Math.PI / 6),
  clockwork: { x: governorBall.centre[0], y: governorBall.centre[1], z: governorBall.centre[2] },
  weight: { x: 0, y: weight.rest + weightHeight / 2, z: 0 },
};
