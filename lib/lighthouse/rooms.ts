import { floorBuild, hatches, inStairSpace, stair, storeyOf, storeys, weightTube, within, wrapHalf, wrapTurn, type Storey } from "./interior.ts";
import { door, openings, type Opening } from "./openings.ts";
import { bore, courses, sectionAlong, sectionNormal } from "./tower.ts";

/**
 * The rooms: the boards of every floor above the entrance, and the furniture of every storey from the entrance to the
 * watch room. Each item is a few simple solids (boxes, slabs curved to the wall, cylinders) in wood or iron, placed
 * from the model's numbers: the bore, each storey's floor and ceiling, its floor's hatch, the stair's space, the
 * openings and the section plane. Heights are metres above chart datum, plan angles atan2(z, x) (tower.ts). The scene,
 * the labels, the climb and the fallback drawings read this file.
 *
 * Rooms are furnished whole, in both halves of the plan, because the climb sees them with the section off. Nothing
 * stands near the section plane, so the plane cuts only the boards and nothing needs a cap. The module checks itself
 * as it loads and throws, as interior.ts does, so a room that breaks a rule never loads.
 */

const degrees = Math.PI / 180;

/** Clearances, metres (the opening's in radians). Faces that touch flicker, so nothing touches anything else. */
const clearance = {
  /** From the bore's face, whose stones stand a millimetre or two proud of the bore. */
  wall: 0.006,
  /** Above the boards, or above the entrance's floor (its stones' top faces stand 3 mm under the course's top). */
  floor: 0.003,
  /** Under the beams of the floor above. */
  ceiling: 0.01,
  /** Between two items. */
  between: 0.004,
  /** From the weight tube. */
  tube: 0.02,
  /** From the section plane on either side, so the plane cuts no item. */
  plane: 0.2,
  /** Beyond an opening's width at the bore, on each side. */
  opening: 2 * degrees,
} as const;

/** Furniture stands against the wall with its back this far from the axis. */
const back = bore - clearance.wall;

/** Furniture placed beside the section plane stands this far from it: the clearance, and room for a lid's overhang. */
const planeMargin = clearance.plane + 0.03;

/** Plan angles of the section plane's two half-lines from the axis: east of it, and west. */
const planeEast = Math.atan2(sectionAlong[1], sectionAlong[0]);
const planeWest = planeEast + Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// The floors' boards
// ---------------------------------------------------------------------------------------------------------------

/**
 * The boards run square to the section plane, so the plane cuts across them; each floor's are laid in a sweep across
 * it, from one side of the plan to the other, the direction alternating floor by floor.
 */
export const boardLayout = {
  /** Centre to centre across the floor, and the open joint between neighbours. */
  pitch: 0.2,
  joint: 0.004,
  /** Their ends run this far into the wall, so no face of a board lies on the stone's. */
  runIn: 0.03,
  /** Clear of the weight tube's collar, whose top stands a centimetre under the boards' top. */
  collarGap: 0.005,
  /** They rest on the beams, clear of them by this. */
  rest: 0.006,
  /** The plan direction they run in (x, z): the section plane's normal. */
  direction: sectionNormal,
} as const;

export type PlanPoint = readonly [x: number, z: number];

export type Board = {
  readonly id: number;
  /** The storey whose floor it is: 1 for the water storey's (the entrance stands on the solid base). */
  readonly storey: number;
  /** Its place in its floor's laying order: 0 for the first board, 1 for the last. */
  readonly order: number;
  /** Its outline in plan, wound with positive area in (x, z). */
  readonly outline: readonly PlanPoint[];
  readonly bottom: number;
  readonly top: number;
};

const arcStep = 2 * degrees;

function planAt(radius: number, angle: number): PlanPoint {
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

const alongOf = (p: PlanPoint) => p[0] * sectionAlong[0] + p[1] * sectionAlong[1];
const acrossOf = (p: PlanPoint) => p[0] * sectionNormal[0] + p[1] * sectionNormal[1];

/**
 * Half a floor as one simple polygon (positive area): from plan angle `from` half a turn round the wall (stepping in
 * round the hatch) and back round the tube's collar. The half-lines that close it lie on a joint between boards.
 */
function halfFloor(hatch: (typeof hatches)[number], from: number): PlanPoint[] {
  const outer = bore + boardLayout.runIn;
  const inner = weightTube.collar + boardLayout.collarGap;
  const steps = Math.ceil(Math.PI / arcStep);
  const edges = [hatch.from, hatch.to]
    .map((edge) => ({ edge, off: wrapTurn(edge - from) }))
    .filter(({ off }) => off > 1e-6 && off < Math.PI - 1e-6);
  const angles = [
    ...Array.from({ length: steps + 1 }, (_, k) => ({ angle: from + (Math.PI * k) / steps, edge: undefined as number | undefined })),
    ...edges.map(({ edge, off }) => ({ angle: from + off, edge })),
  ]
    .filter(({ angle, edge }) => edge !== undefined || edges.every(({ off }) => Math.abs(from + off - angle) > 1e-6))
    .sort((a, b) => a.angle - b.angle);
  const points: PlanPoint[] = [];
  for (const { angle, edge } of angles) {
    if (edge === undefined) points.push(planAt(within(angle, hatch.from, hatch.to) ? hatch.inner : outer, angle));
    else if (edge === hatch.from) points.push(planAt(outer, angle), planAt(hatch.inner, angle));
    else points.push(planAt(hatch.inner, angle), planAt(outer, angle));
  }
  for (let k = steps; k >= 0; k -= 1) points.push(planAt(inner, from + (Math.PI * k) / steps));
  return points;
}

type ClipNode = { readonly point: PlanPoint; readonly kind: "inside" | "exit" | "entry"; readonly along: number };

/**
 * The parts of a simple polygon (positive area) on the side of a line where `side` is positive, each a simple
 * polygon: the outline is cut where it crosses the line, and each part closes along the line between a crossing and
 * the next one along it.
 */
function clipToSide(polygon: readonly PlanPoint[], side: (p: PlanPoint) => number, along: (p: PlanPoint) => number): PlanPoint[][] {
  const signs = polygon.map((p) => side(p) || 1e-12);
  const nodes: ClipNode[] = [];
  polygon.forEach((a, i) => {
    const j = (i + 1) % polygon.length;
    const b = polygon[j];
    const sa = signs[i] ?? 0;
    const sb = signs[j] ?? 0;
    if (sa > 0) nodes.push({ point: a, kind: "inside", along: 0 });
    if (b && sa > 0 !== sb > 0) {
      const f = sa / (sa - sb);
      const point: PlanPoint = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      nodes.push({ point, kind: sa > 0 ? "exit" : "entry", along: along(point) });
    }
  });
  const crossings = nodes.flatMap((node, i) => (node.kind === "inside" ? [] : [i])).sort((i, j) => (nodes[i]?.along ?? 0) - (nodes[j]?.along ?? 0));
  if (crossings.length === 0) return (signs[0] ?? 0) > 0 ? [polygon.slice()] : [];
  const partner = new Map<number, number>();
  for (let k = 0; k + 1 < crossings.length; k += 2) {
    const a = crossings[k] ?? 0;
    const b = crossings[k + 1] ?? 0;
    if (nodes[a]?.kind === nodes[b]?.kind) throw new Error("a board's outline crosses its edge the same way twice");
    partner.set(a, b);
    partner.set(b, a);
  }
  const visited = nodes.map(() => false);
  const parts: PlanPoint[][] = [];
  nodes.forEach((node, start) => {
    if (visited[start] || node.kind === "exit") return;
    const part: PlanPoint[] = [];
    let i = start;
    while (!visited[i]) {
      visited[i] = true;
      const current = nodes[i];
      if (!current) break;
      part.push(current.point);
      i = current.kind === "exit" ? (partner.get(i) ?? start) : (i + 1) % nodes.length;
    }
    parts.push(part);
  });
  return parts;
}

function planArea(outline: readonly PlanPoint[]): number {
  let sum = 0;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length] ?? a;
    sum += a[0] * b[1] - b[0] * a[1];
  });
  return sum / 2;
}

/** Pieces smaller than this (square metres) are left out: slivers at the wall that would hardly show. */
const smallestBoard = 2e-4;

function floorBoards(storey: Storey): Omit<Board, "id">[] {
  const hatch = hatches[storey.index - 1];
  if (!hatch) return [];
  const top = storey.floor;
  const bottom = top - floorBuild.boards + boardLayout.rest;
  const halves = [halfFloor(hatch, planeEast - Math.PI / 2), halfFloor(hatch, planeEast + Math.PI / 2)];
  const reach = Math.ceil((bore + boardLayout.runIn) / boardLayout.pitch);
  const pieces: { strip: number; across: number; outline: PlanPoint[] }[] = [];
  for (let strip = -reach; strip < reach; strip += 1) {
    const from = strip * boardLayout.pitch + boardLayout.joint / 2;
    const to = (strip + 1) * boardLayout.pitch - boardLayout.joint / 2;
    const half = halves[strip >= 0 ? 0 : 1] ?? [];
    for (const part of clipToSide(half, (p) => alongOf(p) - from, acrossOf)) {
      for (const outline of clipToSide(part, (p) => to - alongOf(p), acrossOf)) {
        if (planArea(outline) < smallestBoard) continue;
        const across = outline.reduce((sum, p) => sum + acrossOf(p), 0) / outline.length;
        pieces.push({ strip, across, outline });
      }
    }
  }
  // Odd floors are laid from the west side of the plan, even floors from the east.
  const sweep = storey.index % 2 === 1 ? 1 : -1;
  pieces.sort((a, b) => sweep * (a.strip - b.strip) || a.across - b.across);
  return pieces.map((piece, i) => ({ storey: storey.index, order: pieces.length > 1 ? i / (pieces.length - 1) : 0, outline: piece.outline, bottom, top }));
}

export const boards: readonly Board[] = storeys.flatMap(floorBoards).map((board, id) => ({ id, ...board }));

// ---------------------------------------------------------------------------------------------------------------
// The furniture
// ---------------------------------------------------------------------------------------------------------------

export type Material = "wood" | "iron";
export type Point3 = readonly [x: number, y: number, z: number];

/**
 * A solid of an item. A box's size runs along its own axes: x toward plan angle `yaw`, y up, z toward yaw + 90°. A
 * sector is a slab curved to the wall: radii, plan angles (unwrapped, from < to) and heights. A cylinder runs between
 * the centres of its two ends. `intoWall` marks a solid that runs on into the masonry (the range's flue).
 */
export type Solid = { readonly material: Material; readonly intoWall: boolean } & (
  | { readonly kind: "box"; readonly centre: Point3; readonly size: Point3; readonly yaw: number }
  | { readonly kind: "sector"; readonly radii: readonly [number, number]; readonly angles: readonly [number, number]; readonly heights: readonly [number, number] }
  | { readonly kind: "cylinder"; readonly from: Point3; readonly to: Point3; readonly radius: number }
);

export const itemKinds = [
  "coal bunker",
  "workbench",
  "chest",
  "tank",
  "shelves",
  "cask",
  "crate",
  "range",
  "dresser",
  "table",
  "chair",
  "bench",
  "bunk",
  "washstand",
  "armchair",
  "settle",
  "cupboard",
  "desk",
  "barometer",
  "clock",
  "telescope",
] as const;
export type ItemKind = (typeof itemKinds)[number];

export type Item = {
  readonly id: number;
  readonly storey: number;
  readonly kind: ItemKind;
  /** Its place in its storey's laying order: 0 for the first item, 1 for the last. */
  readonly order: number;
  readonly solids: readonly Solid[];
};

type Draft = { readonly kind: ItemKind; readonly solids: readonly Solid[] };

function box(material: Material, centre: Point3, size: Point3, yaw: number, intoWall = false): Solid {
  return { kind: "box", material, centre, size, yaw, intoWall };
}

function sector(material: Material, radii: readonly [number, number], angles: readonly [number, number], heights: readonly [number, number]): Solid {
  return { kind: "sector", material, radii, angles, heights, intoWall: false };
}

function cylinder(material: Material, from: Point3, to: Point3, radius: number, intoWall = false): Solid {
  return { kind: "cylinder", material, from, to, radius, intoWall };
}

/** A frame in plan: an origin and a heading; `along` runs toward the heading, `across` a quarter turn on from it. */
type Frame = { readonly x: number; readonly z: number; readonly heading: number };

function planIn(frame: Frame, along: number, across: number): PlanPoint {
  const c = Math.cos(frame.heading);
  const s = Math.sin(frame.heading);
  return [frame.x + along * c - across * s, frame.z + along * s + across * c];
}

/** A box in a frame: its centre at (along, across), its size (along, height, across), from `bottom` up. */
function boxIn(frame: Frame, material: Material, along: number, across: number, size: Point3, bottom: number): Solid {
  const [x, z] = planIn(frame, along, across);
  return box(material, [x, bottom + size[1] / 2, z], size, frame.heading);
}

/** A vertical cylinder in a frame. */
function postIn(frame: Frame, material: Material, along: number, across: number, radius: number, from: number, to: number): Solid {
  const [x, z] = planIn(frame, along, across);
  return cylinder(material, [x, from, z], [x, to, z], radius);
}

/** A frame on the axis facing the wall at a plan angle: `along` is the distance from the axis. */
const wallFrame = (angle: number): Frame => ({ x: 0, z: 0, heading: angle });

/**
 * The distance from the axis of the back face of a box against the wall, `width` wide and its middle `offset` to the
 * side of the frame's heading, whose back corners stand `inset` in from the furniture's back circle.
 */
function wallBack(width: number, offset = 0, inset = 0): number {
  const r = back - inset;
  const reach = Math.abs(offset) + width / 2;
  return Math.sqrt(r * r - reach * reach);
}

/** The plan angle at which a point `radius` from the axis stands `distance` from a radial line at `edge`, on `side`. */
function offLine(edge: number, side: 1 | -1, radius: number, distance: number): number {
  return edge + side * Math.asin(Math.min(1, distance / radius));
}

/** The plan angle at which a box against the wall (depth, width) stands `distance` from a radial line at `edge`. */
function wallBoxOff(edge: number, side: 1 | -1, depth: number, width: number, distance: number): number {
  const front = wallBack(width) - depth;
  return edge + side * (Math.atan2(width / 2, front) + Math.asin(distance / Math.hypot(front, width / 2)));
}

/** An opening's span of plan angles at the bore, with the clearance beyond it. */
function openingSpan(opening: Opening): readonly [number, number] {
  const half = Math.asin(opening.inside / bore) + clearance.opening;
  return [opening.angle - half, opening.angle + half];
}

/** The storey's opening at this plan angle (to the nearest degree). */
function openingIn(storey: Storey, degreesAngle: number): Opening {
  const opening = openings.find((o) => storeyOf(o)?.index === storey.index && Math.abs(wrapHalf(o.angle - degreesAngle * degrees)) < 0.5 * degrees);
  if (!opening) throw new Error(`no opening at ${degreesAngle}° in the ${storey.id} storey`);
  return opening;
}

/**
 * The first plan angle from `from`, toward greater angles, where the stair's space leaves the wall clear from the
 * floor up to `height` (sampled from inside the stair's inner edge to the wall).
 */
function clearUnderStair(storey: Storey, from: number, height: number): number {
  const radii = [stair.inner - 0.11, (stair.inner + back) / 2, back];
  const levels = Math.ceil(height / 0.1);
  for (let angle = from; angle < from + 2 * Math.PI; angle += 0.5 * degrees) {
    const blocked = radii.some((radius) => {
      const [x, z] = planAt(radius, angle);
      return Array.from({ length: levels + 1 }, (_, k) => storey.floor + (height * k) / levels).some((y) => inStairSpace(x, y, z));
    });
    if (!blocked) return angle;
  }
  throw new Error(`the stair leaves no wall clear in the ${storey.id} storey`);
}

/** A plan angle in the turn that starts at `base` (the stair's and the hatches' angles are unwrapped over many turns). */
const after = (base: number, angle: number) => base + wrapTurn(angle - base);

/** Converts a length along the wall at `radius` to a plan angle. */
const arc = (length: number, radius: number) => length / radius;

// Items. Each takes the storey and its place, and returns its solids; sizes are a keeper's furniture, in metres.

function tank(storey: Storey, from: number, to: number, height: number): Draft {
  const base = storey.floor + clearance.floor;
  const depth = 0.7;
  const inner = back - depth;
  const bearer = 0.1;
  const middle = (from + to) / 2;
  const top = base + bearer + height;
  const [lidX, lidZ] = planAt(inner + depth / 2, middle);
  return {
    kind: "tank",
    solids: [
      ...[from + arc(0.25, inner), to - arc(0.25, inner)].map((angle) => boxIn(wallFrame(angle), "wood", wallBack(0.1) - (depth + 0.03) / 2, 0, [depth + 0.03, bearer, 0.1], base)),
      sector("iron", [inner, back], [from, to], [base + bearer - 0.005, top]),
      cylinder("iron", [lidX, top - 0.01, lidZ], [lidX, top + 0.03, lidZ], 0.2),
    ],
  };
}

function cask(storey: Storey, angle: number): Draft {
  const base = storey.floor + clearance.floor;
  const radius = 0.27;
  const hoop = radius + 0.006;
  const frame = wallFrame(angle);
  const centre = back - hoop - 0.002;
  return {
    kind: "cask",
    solids: [
      postIn(frame, "wood", centre, 0, radius, base, base + 0.8),
      ...[0.1, 0.38, 0.66].map((h) => postIn(frame, "iron", centre, 0, hoop, base + h, base + h + 0.05)),
    ],
  };
}

/** The plan angle a cask against the wall takes up on either side of its middle. */
const caskHalf = Math.asin((0.276 + 0.002) / (back - 0.278));

/** A crate's depth from the wall, height and width. */
const crateSize: Point3 = [0.44, 0.4, 0.55];

function crate(angle: number, offset: number, bottom: number): Draft {
  return { kind: "crate", solids: [boxIn(wallFrame(angle), "wood", wallBack(crateSize[2], offset) - crateSize[0] / 2, offset, crateSize, bottom)] };
}

function shelves(storey: Storey, from: number, to: number, depth: number, height: number, cans: boolean): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - depth;
  const side = arc(0.03, inner);
  const levels = [0.06, 0.55, 1.05, 1.55];
  const solids: Solid[] = [
    sector("wood", [inner, back], [from, from + side], [base, base + height]),
    sector("wood", [inner, back], [to - side, to], [base, base + height]),
    sector("wood", [inner - 0.01, back - 0.002], [from - arc(0.01, inner), to + arc(0.01, inner)], [base + height - 0.005, base + height + 0.03]),
    ...levels.map((level) => sector("wood", [inner + 0.005, back - 0.003], [from + side - arc(0.005, inner), to - side + arc(0.005, inner)], [base + level, base + level + 0.025])),
  ];
  if (cans) {
    const count = Math.max(1, Math.floor(((to - from - 2 * side) * (inner + depth / 2)) / 0.26));
    levels.slice(1, 3).forEach((level, row) => {
      for (let k = 0; k < count; k += 1) {
        const angle = from + side + ((to - from - 2 * side) * (k + 0.5 + (row % 2) * 0.25)) / (count + 0.25);
        const [x, z] = planAt(inner + depth / 2, angle);
        const y = base + level + 0.025;
        solids.push(cylinder("iron", [x, y - 0.002, z], [x, y + 0.24, z], 0.085));
      }
    });
  }
  return { kind: "shelves", solids };
}

/** The range's width along the wall, depth from it and the height of its hob. */
export const rangeSize = { width: 0.7, depth: 0.55, hob: 0.8 } as const;

function range(storey: Storey, angle: number): Draft {
  const base = storey.floor + clearance.floor;
  const frame = wallFrame(angle);
  const { width, depth, hob } = rangeSize;
  const rear = wallBack(width);
  const front = rear - depth;
  const flue = { radius: 0.075, along: rear - 0.15, bend: 2.2 };
  const [fx, fz] = planIn(frame, flue.along, 0);
  const [wx, wz] = planIn(frame, bore + 0.25, 0);
  return {
    kind: "range",
    solids: [
      boxIn(frame, "iron", rear - depth / 2, 0, [depth, hob - 0.03, width], base),
      boxIn(frame, "iron", wallBack(width + 0.04) - (depth + 0.03) / 2, 0, [depth + 0.03, 0.04, width + 0.04], base + hob - 0.035),
      boxIn(frame, "iron", front - 0.005, -0.15, [0.03, 0.36, 0.3], base + 0.2),
      boxIn(frame, "iron", front - 0.005, 0.2, [0.03, 0.2, 0.2], base + 0.42),
      cylinder("iron", [fx, base + hob, fz], [fx, base + flue.bend + flue.radius, fz], flue.radius),
      cylinder("iron", [fx, base + flue.bend, fz], [wx, base + flue.bend, wz], flue.radius * 0.96, true),
    ],
  };
}

function dresser(storey: Storey, from: number, to: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - 0.45;
  const upper = back - 0.26;
  const side = arc(0.025, upper);
  return {
    kind: "dresser",
    solids: [
      sector("wood", [inner, back], [from, to], [base, base + 0.82]),
      sector("wood", [inner - 0.02, back - 0.002], [from - arc(0.012, inner), to + arc(0.012, inner)], [base + 0.815, base + 0.85]),
      sector("wood", [upper, back], [from, from + side], [base + 0.845, base + 1.85]),
      sector("wood", [upper, back], [to - side, to], [base + 0.845, base + 1.85]),
      ...[1.2, 1.52].map((level) => sector("wood", [upper + 0.01, back - 0.003], [from + side - arc(0.005, upper), to - side + arc(0.005, upper)], [base + level, base + level + 0.025])),
      sector("wood", [upper - 0.015, back - 0.002], [from - arc(0.01, upper), to + arc(0.01, upper)], [base + 1.85, base + 1.88]),
    ],
  };
}

function table(storey: Storey, frame: Frame, length: number, width: number): Draft {
  const base = storey.floor + clearance.floor;
  const height = 0.75;
  const leg = 0.05;
  return {
    kind: "table",
    solids: [
      boxIn(frame, "wood", 0, 0, [width, 0.035, length], base + height - 0.035),
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => boxIn(frame, "wood", a * (width / 2 - 0.06), b * (length / 2 - 0.06), [leg, height - 0.025, leg], base))),
    ],
  };
}

/** A chair facing its frame's heading. */
function chair(storey: Storey, frame: Frame): Draft {
  const base = storey.floor + clearance.floor;
  const leg = 0.035;
  const half = 0.18;
  return {
    kind: "chair",
    solids: [
      boxIn(frame, "wood", 0, 0, [0.42, 0.03, 0.42], base + 0.43),
      boxIn(frame, "wood", half, -half, [leg, 0.44, leg], base),
      boxIn(frame, "wood", half, half, [leg, 0.44, leg], base),
      boxIn(frame, "wood", -half, -half, [leg, 0.95, leg], base),
      boxIn(frame, "wood", -half, half, [leg, 0.95, leg], base),
      boxIn(frame, "wood", -half, 0, [0.02, 0.32, 0.36], base + 0.58),
    ],
  };
}

function bench(storey: Storey, from: number, to: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - 0.4;
  const end = arc(0.06, inner);
  return {
    kind: "bench",
    solids: [
      sector("wood", [inner, back - 0.03], [from, to], [base + 0.43, base + 0.47]),
      sector("wood", [inner + 0.02, back - 0.05], [from + end, from + end + arc(0.035, inner)], [base, base + 0.435]),
      sector("wood", [inner + 0.02, back - 0.05], [to - end - arc(0.035, inner), to - end], [base, base + 0.435]),
      sector("wood", [inner + 0.03, inner + 0.055], [from + end + arc(0.01, inner), to - end - arc(0.01, inner)], [base + 0.25, base + 0.33]),
    ],
  };
}

/** The bunks' depth from the wall and length along it, and the heights of their two tiers' boards. */
export const bunk = { depth: 0.75, length: 1.95, ends: 0.03, tiers: [0.3, 1.22], height: 1.75 } as const;

/** The lower bunk with the ends that carry both tiers; the upper bunk (`upper`) is laid between them, clear of them. */
function bunkTier(storey: Storey, from: number, to: number, upper: boolean): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - bunk.depth;
  const middle = back - bunk.depth / 2;
  const end = arc(bunk.ends, middle);
  const level = bunk.tiers[upper ? 1 : 0];
  const inside = upper ? arc(clearance.between + 0.002, inner) : -arc(0.01, inner);
  const span: readonly [number, number] = [from + end + inside, to - end - inside];
  const solids: Solid[] = [
    sector("wood", [inner + 0.02, back - 0.003], span, [base + level, base + level + 0.04]),
    sector("wood", [inner + 0.01, inner + 0.035], span, [base + level - 0.1, base + level + 0.23]),
  ];
  if (!upper) {
    solids.push(sector("wood", [inner, back], [from, from + end], [base, base + bunk.height]), sector("wood", [inner, back], [to - end, to], [base, base + bunk.height]));
  }
  return { kind: "bunk", solids };
}

/** A chest against the wall: its body and its lid. */
function chest(storey: Storey, angle: number): Draft {
  const base = storey.floor + clearance.floor;
  const frame = wallFrame(angle);
  const width = 0.85;
  const depth = 0.48;
  return {
    kind: "chest",
    solids: [
      boxIn(frame, "wood", wallBack(width) - depth / 2, 0, [depth, 0.42, width], base),
      boxIn(frame, "wood", wallBack(width + 0.02) - (depth + 0.02) / 2, 0, [depth + 0.02, 0.05, width + 0.02], base + 0.415),
      ...[-0.25, 0.25].map((offset) => boxIn(frame, "iron", wallBack(width) - depth - 0.0025, offset, [0.025, 0.39, 0.04], base + 0.005)),
    ],
  };
}

function washstand(storey: Storey, angle: number): Draft {
  const base = storey.floor + clearance.floor;
  const frame = wallFrame(angle);
  const width = 0.65;
  const depth = 0.42;
  const rear = wallBack(width + 0.03);
  const [x, z] = planIn(frame, rear - (depth + 0.03) / 2, 0);
  return {
    kind: "washstand",
    solids: [
      boxIn(frame, "wood", wallBack(width) - depth / 2, 0, [depth, 0.78, width], base),
      boxIn(frame, "wood", rear - (depth + 0.03) / 2, 0, [depth + 0.03, 0.03, width + 0.03], base + 0.775),
      cylinder("iron", [x, base + 0.8, z], [x, base + 0.88, z], 0.17),
    ],
  };
}

/** An armchair facing its frame's heading. */
function armchair(storey: Storey, frame: Frame): Draft {
  const base = storey.floor + clearance.floor;
  const leg = 0.05;
  const half = 0.22;
  return {
    kind: "armchair",
    solids: [
      boxIn(frame, "wood", 0, 0, [0.5, 0.06, 0.5], base + 0.38),
      boxIn(frame, "wood", half, -half, [leg, 0.635, leg], base),
      boxIn(frame, "wood", half, half, [leg, 0.635, leg], base),
      boxIn(frame, "wood", -half, -half, [leg, 0.98, leg], base),
      boxIn(frame, "wood", -half, half, [leg, 0.98, leg], base),
      boxIn(frame, "wood", -half, 0, [0.03, 0.44, 0.46], base + 0.5),
      boxIn(frame, "wood", 0.01, -0.25, [0.52, 0.04, 0.06], base + 0.62),
      boxIn(frame, "wood", 0.01, 0.25, [0.52, 0.04, 0.06], base + 0.62),
    ],
  };
}

function roundTable(storey: Storey, frame: Frame): Draft {
  const base = storey.floor + clearance.floor;
  return {
    kind: "table",
    solids: [
      postIn(frame, "wood", 0, 0, 0.28, base + 0.66, base + 0.69),
      postIn(frame, "wood", 0, 0, 0.04, base + 0.04, base + 0.665),
      postIn(frame, "wood", 0, 0, 0.2, base, base + 0.045),
    ],
  };
}

function settle(storey: Storey, from: number, to: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - 0.5;
  const end = arc(0.035, inner);
  const span = [from + end - arc(0.005, inner), to - end + arc(0.005, inner)] as const;
  return {
    kind: "settle",
    solids: [
      sector("wood", [inner, back - 0.06], span, [base + 0.42, base + 0.46]),
      sector("wood", [back - 0.065, back - 0.025], span, [base, base + 1.15]),
      sector("wood", [inner + 0.01, inner + 0.035], span, [base + 0.06, base + 0.425]),
      sector("wood", [inner, back - 0.002], [from, from + end], [base, base + 0.68]),
      sector("wood", [inner, back - 0.002], [to - end, to], [base, base + 0.68]),
    ],
  };
}

function cupboard(storey: Storey, from: number, to: number, depth: number, height: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - depth;
  return {
    kind: "cupboard",
    solids: [
      sector("wood", [inner, back], [from, to], [base, base + height]),
      sector("wood", [inner - 0.02, back - 0.002], [from - arc(0.012, inner), to + arc(0.012, inner)], [base + height - 0.005, base + height + 0.03]),
    ],
  };
}

/** The desk's width along the wall and the depth of its top. */
export const deskSize = { width: 1.2, depth: 0.62 } as const;

/** A desk against the wall at a plan angle: a top on two pedestals, its top under `height`. */
function desk(storey: Storey, angle: number, height: number): Draft {
  const base = storey.floor + clearance.floor;
  const frame = wallFrame(angle);
  const { width, depth } = deskSize;
  const rear = wallBack(width);
  const front = rear - depth;
  const pedestal = { width: 0.38, offset: 0.38 };
  const pedestalRear = wallBack(pedestal.width, pedestal.offset);
  const pedestalDepth = pedestalRear - (front + 0.03);
  return {
    kind: "desk",
    solids: [
      boxIn(frame, "wood", rear - depth / 2, 0, [depth, 0.035, width], base + height - 0.035),
      ...[-1, 1].map((side) => boxIn(frame, "wood", pedestalRear - pedestalDepth / 2, side * pedestal.offset, [pedestalDepth, height - 0.03, pedestal.width], base)),
    ],
  };
}

/** The front of the desk at a plan angle, from the axis, for the chair that faces it. */
const deskFront = () => wallBack(deskSize.width) - deskSize.depth;

/** A case hung on the wall with a round dial on its front: the barometer and the clock. */
function walled(storey: Storey, kind: "barometer" | "clock", angle: number): Draft {
  const frame = wallFrame(angle);
  const spec =
    kind === "barometer"
      ? { depth: 0.05, width: 0.11, bottom: 1.0, height: 0.95, dial: 0.115, dialAt: 1.22, dialDepth: 0.03 }
      : { depth: 0.12, width: 0.34, bottom: 1.78, height: 0.4, dial: 0.14, dialAt: 2.0, dialDepth: 0.012 };
  const rear = wallBack(spec.width);
  const front = rear - spec.depth;
  const [x0, z0] = planIn(frame, front + 0.01, 0);
  const [x1, z1] = planIn(frame, front - spec.dialDepth, 0);
  const y = storey.floor + spec.dialAt;
  return {
    kind,
    solids: [
      boxIn(frame, "wood", rear - spec.depth / 2, 0, [spec.depth, spec.height, spec.width], storey.floor + spec.bottom),
      cylinder(kind === "clock" ? "iron" : "wood", [x0, y, z0], [x1, y, z1], spec.dial),
    ],
  };
}

/** A telescope on two brackets on the wall, along it. */
function telescope(storey: Storey, angle: number): Draft {
  const frame = wallFrame(angle);
  const y = storey.floor + 1.72;
  const reach = 0.52;
  const radius = 0.055;
  const along = Math.sqrt((back - radius - 0.01) ** 2 - reach * reach);
  const point = (across: number): Point3 => {
    const [x, z] = planIn(frame, along, across);
    return [x, y, z];
  };
  return {
    kind: "telescope",
    solids: [
      cylinder("iron", point(-0.42), point(0.38), 0.045),
      cylinder("iron", point(0.36), point(reach), radius),
      cylinder("iron", point(-reach), point(-0.4), 0.025),
      ...[-0.28, 0.28].map((across) => {
        const rear = wallBack(0.04, across);
        const depth = rear - (along - 0.03);
        return boxIn(frame, "iron", rear - depth / 2, across, [depth, 0.04, 0.04], y - 0.045 - 0.035);
      }),
    ],
  };
}

function coalBunker(storey: Storey, from: number, to: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - 0.6;
  return {
    kind: "coal bunker",
    solids: [
      sector("wood", [inner, back], [from, to], [base, base + 0.9]),
      sector("wood", [inner - 0.015, back - 0.002], [from - arc(0.012, inner), to + arc(0.012, inner)], [base + 0.895, base + 0.93]),
    ],
  };
}

function workbench(storey: Storey, from: number, to: number): Draft {
  const base = storey.floor + clearance.floor;
  const inner = back - 0.62;
  const leg = 0.07;
  const legs = [from + arc(0.08, inner), to - arc(0.08, inner)].flatMap((angle) =>
    [inner + 0.06, back - 0.09].map((radius) => {
      const [x, z] = planAt(radius, angle);
      return box("wood", [x, base + 0.44, z], [leg, 0.88, leg], angle);
    }),
  );
  const [vx, vz] = planAt(inner - 0.04, to - arc(0.3, inner));
  return {
    kind: "workbench",
    solids: [
      sector("wood", [inner, back], [from, to], [base + 0.86, base + 0.91]),
      ...legs,
      sector("wood", [inner + 0.03, back - 0.03], [from + arc(0.06, inner), to - arc(0.06, inner)], [base + 0.15, base + 0.18]),
      box("iron", [vx, base + 0.92, vz], [0.12, 0.14, 0.2], to - arc(0.3, inner)),
    ],
  };
}

// The storeys' furniture: what stands in the kept half first (the section shows it), then the cut half's.

function entrance(storey: Storey): Draft[] {
  const [doorFrom] = openingSpan(door);
  const bunkerFrom = offLine(planeWest, 1, back - 0.62, planeMargin);
  const bunkerTo = bunkerFrom + arc(1.6, back);
  const benchTo = doorFrom - arc(0.06, back);
  return [
    coalBunker(storey, bunkerFrom, bunkerTo),
    workbench(storey, benchTo - arc(1.9, back), benchTo),
    chest(storey, wallBoxOff(planeWest, -1, 0.5, 0.87, planeMargin)),
  ];
}

function water(storey: Storey): Draft[] {
  const height = 1.3;
  const [windowFrom] = openingSpan(openingIn(storey, 330));
  const hatch = hatches[storey.index - 1];
  const keptFrom = clearUnderStair(storey, planeWest, height + 0.15);
  const cutFrom = offLine(planeEast, 1, back - 0.73, planeMargin);
  const cutTo = after(planeEast, hatch?.from ?? 0) - arc(0.05, back - 0.73);
  const split = (cutFrom + cutTo) / 2;
  const gap = arc(0.06, back - 0.73);
  return [
    tank(storey, keptFrom, windowFrom - arc(0.05, back), height),
    tank(storey, cutFrom, split - gap, 1.5),
    tank(storey, split + gap, cutTo, 1.5),
  ];
}

function oil(storey: Storey): Draft[] {
  const height = 1.3;
  const hatch = hatches[storey.index - 1];
  const keptFrom = offLine(planeWest, 1, back - 0.73, planeMargin);
  const keptTo = after(planeWest, hatch?.from ?? 0) - arc(0.05, back - 0.73);
  const split = (keptFrom + keptTo) / 2;
  const gap = arc(0.06, back - 0.73);
  const cutTo = offLine(planeWest, -1, back - 0.73, planeMargin);
  return [tank(storey, keptFrom, split - gap, height), tank(storey, split + gap, keptTo, height), tank(storey, cutTo - arc(1.5, back), cutTo, height)];
}

function store(storey: Storey): Draft[] {
  const window = openingIn(storey, 300);
  const [windowFrom, windowTo] = openingSpan(window);
  const hatch = hatches[storey.index - 1];
  const first = clearUnderStair(storey, planeWest, 0.85) + caskHalf;
  const step = 2 * caskHalf + arc(0.03, back - 0.28);
  const rackTo = offLine(planeEast, -1, back - 0.45, planeMargin);
  const sill = (courses[window.course]?.bottom ?? 0) - 0.05;
  const lower = storey.floor + clearance.floor;
  const crateAt = (windowFrom + windowTo) / 2;
  // Two crates side by side under the window and one on them; the next cask stands clear of their outer front corner.
  const crateOffset = (crateSize[2] + 0.03) / 2;
  const crateReach = crateOffset + crateSize[2] / 2;
  const cratesTo = crateAt + Math.atan2(crateReach, wallBack(crateSize[2], crateOffset) - crateSize[0]);
  const cutRackFrom = offLine(planeEast, 1, back - 0.45, planeMargin);
  const cutCasksTo = after(planeEast, hatch?.from ?? 0) - arc(0.02, back - 0.56) - caskHalf;
  const stacked = lower + crateSize[1] + clearance.between + 0.002;
  if (stacked + crateSize[1] > sill) throw new Error("the store's crates stand in front of its window");
  return [
    shelves(storey, rackTo - arc(0.75, back), rackTo, 0.45, 2.0, true),
    cask(storey, first),
    cask(storey, first + step),
    crate(crateAt, -crateOffset, lower),
    crate(crateAt, crateOffset, lower),
    crate(crateAt, 0, stacked),
    cask(storey, cratesTo + caskHalf + arc(0.03, back)),
    shelves(storey, cutRackFrom, cutRackFrom + arc(1.2, back), 0.45, 2.0, true),
    cask(storey, cutCasksTo),
    cask(storey, cutCasksTo - step),
  ];
}

function kitchen(storey: Storey): Draft[] {
  const hatch = hatches[storey.index - 1];
  const rangeAt = wallBoxOff(after(planeWest, hatch?.from ?? 0), -1, 0.55 + 0.03, 0.74, 0.05);
  // The dresser ends a few centimetres short of the range's side, where it stands at the dresser's inner radius.
  const dresserInner = back - 0.47;
  const rangeSide = rangeAt - Math.atan2(0.37, Math.sqrt(dresserInner * dresserInner - 0.37 * 0.37));
  const dresserTo = rangeSide - arc(0.04 + 0.012, dresserInner);
  const dresserFrom = offLine(planeWest, 1, dresserInner, planeMargin) + arc(0.012, dresserInner);
  const middle = planeWest + Math.PI / 2;
  const centre = planAt(0.62, middle);
  const tableFrame: Frame = { x: centre[0], z: centre[1], heading: middle };
  const seat = (side: 1 | -1): Frame => {
    const [x, z] = planIn(tableFrame, 0, side * 0.7);
    return { x, z, heading: middle - side * (Math.PI / 2) };
  };
  const benchTo = offLine(planeWest, -1, back - 0.4, planeMargin);
  return [
    range(storey, rangeAt),
    dresser(storey, dresserFrom, dresserTo),
    table(storey, tableFrame, 0.9, 0.55),
    chair(storey, seat(-1)),
    chair(storey, seat(1)),
    bench(storey, benchTo - arc(1.6, back), benchTo),
  ];
}

function bedroom(storey: Storey): Draft[] {
  const [windowFrom] = openingSpan(openingIn(storey, 345));
  const bunksTo = windowFrom - arc(0.05, back);
  const bunksFrom = bunksTo - arc(bunk.length, back - bunk.depth / 2);
  if (bunksFrom < clearUnderStair(storey, planeWest, bunk.height + 0.05)) throw new Error("the bunks stand under the bedroom's stair");
  return [
    bunkTier(storey, bunksFrom, bunksTo, false),
    bunkTier(storey, bunksFrom, bunksTo, true),
    chest(storey, wallBoxOff(bunksFrom, -1, 0.5, 0.87, 0.05)),
    washstand(storey, wallBoxOff(planeEast, 1, 0.45, 0.68, planeMargin)),
  ];
}

function sitting(storey: Storey): Draft[] {
  const middle = planeWest + Math.PI / 2;
  const tableAt = planAt(0.7, middle);
  const tableFrame: Frame = { x: tableAt[0], z: tableAt[1], heading: middle };
  const seat = (side: 1 | -1): Frame => {
    const [x, z] = planAt(0.86, middle + side * 50 * degrees);
    return { x, z, heading: Math.atan2(tableAt[1] - z, tableAt[0] - x) };
  };
  const settleTo = offLine(planeWest, -1, back - 0.5, planeMargin);
  const settleFrom = settleTo - arc(1.5, back);
  const cupboardTo = settleFrom - arc(0.1, back);
  return [
    armchair(storey, seat(-1)),
    roundTable(storey, tableFrame),
    armchair(storey, seat(1)),
    settle(storey, settleFrom, settleTo),
    cupboard(storey, cupboardTo - arc(1.0, back), cupboardTo, 0.4, 1.6),
  ];
}

function watch(storey: Storey): Draft[] {
  const window = openingIn(storey, 300);
  const [windowFrom, windowTo] = openingSpan(window);
  const [otherFrom] = openingSpan(openingIn(storey, 345));
  const sill = (courses[window.course]?.bottom ?? 0) - storey.floor - 0.05;
  const chairAt = planAt(deskFront() - 0.33, window.angle);
  const clockAt = windowFrom - arc(0.4, back);
  return [
    desk(storey, window.angle, sill - 0.01),
    chair(storey, { x: chairAt[0], z: chairAt[1], heading: window.angle }),
    walled(storey, "barometer", (windowTo + otherFrom) / 2),
    walled(storey, "clock", clockAt),
    telescope(storey, clockAt - arc(0.85, back)),
    cupboard(storey, offLine(planeWest, -1, back - 0.45, planeMargin) - arc(0.8, back), offLine(planeWest, -1, back - 0.45, planeMargin), 0.45, 0.95),
  ];
}

const furnish: Readonly<Record<Storey["id"], (storey: Storey) => Draft[]>> = {
  entrance,
  water,
  oil,
  store,
  kitchen,
  bedroom,
  sitting,
  watch,
};

export const items: readonly Item[] = storeys
  .flatMap((storey) => {
    const drafts = furnish[storey.id](storey);
    return drafts.map((draft, i) => ({ storey: storey.index, kind: draft.kind, order: drafts.length > 1 ? i / (drafts.length - 1) : 0, solids: draft.solids }));
  })
  .map((item, id) => ({ id, ...item }));

// ---------------------------------------------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------------------------------------------

/** Points on a solid's surface no further apart than `spacing`, for the checks (and for drawings). */
export function solidPoints(solid: Solid, spacing: number): Point3[] {
  const points: Point3[] = [];
  const steps = (length: number) => Math.max(1, Math.ceil(Math.abs(length) / spacing));
  const grid = (nu: number, nv: number, at: (u: number, v: number) => Point3) => {
    for (let i = 0; i <= nu; i += 1) for (let j = 0; j <= nv; j += 1) points.push(at(i / nu, j / nv));
  };
  if (solid.kind === "box") {
    const [cx, cy, cz] = solid.centre;
    const [sx, sy, sz] = solid.size;
    const c = Math.cos(solid.yaw);
    const s = Math.sin(solid.yaw);
    const world = (lx: number, ly: number, lz: number): Point3 => [cx + lx * c - lz * s, cy + ly, cz + lx * s + lz * c];
    for (const sign of [-0.5, 0.5]) {
      grid(steps(sy), steps(sz), (u, v) => world(sign * sx, (u - 0.5) * sy, (v - 0.5) * sz));
      grid(steps(sx), steps(sz), (u, v) => world((u - 0.5) * sx, sign * sy, (v - 0.5) * sz));
      grid(steps(sx), steps(sy), (u, v) => world((u - 0.5) * sx, (v - 0.5) * sy, sign * sz));
    }
  } else if (solid.kind === "sector") {
    const [r0, r1] = solid.radii;
    const [a0, a1] = solid.angles;
    const [y0, y1] = solid.heights;
    const world = (r: number, a: number, y: number): Point3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    const na = steps((a1 - a0) * r1);
    for (const r of [r0, r1]) grid(na, steps(y1 - y0), (u, v) => world(r, a0 + u * (a1 - a0), y0 + v * (y1 - y0)));
    for (const y of [y0, y1]) grid(steps(r1 - r0), na, (u, v) => world(r0 + u * (r1 - r0), a0 + v * (a1 - a0), y));
    for (const a of [a0, a1]) grid(steps(r1 - r0), steps(y1 - y0), (u, v) => world(r0 + u * (r1 - r0), a, y0 + v * (y1 - y0)));
  } else {
    const [fx, fy, fz] = solid.from;
    const d: Point3 = [solid.to[0] - fx, solid.to[1] - fy, solid.to[2] - fz];
    const length = Math.hypot(...d);
    const axis: Point3 = [d[0] / length, d[1] / length, d[2] / length];
    const seed: Point3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cross = (a: Point3, b: Point3): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u0 = cross(axis, seed);
    const un = Math.hypot(...u0);
    const u: Point3 = [u0[0] / un, u0[1] / un, u0[2] / un];
    const v = cross(axis, u);
    const around = Math.max(12, steps(2 * Math.PI * solid.radius));
    const world = (t: number, r: number, a: number): Point3 => {
      const cu = Math.cos(a) * r;
      const cv = Math.sin(a) * r;
      return [fx + d[0] * t + u[0] * cu + v[0] * cv, fy + d[1] * t + u[1] * cu + v[1] * cv, fz + d[2] * t + u[2] * cu + v[2] * cv];
    };
    grid(steps(length), around, (t, a) => world(t, solid.radius, a * 2 * Math.PI));
    for (const t of [0, 1]) grid(steps(solid.radius), around, (r, a) => world(t, r * solid.radius, a * 2 * Math.PI));
  }
  return points;
}

/** Whether a point lies inside a solid grown by `margin` on every side. */
function insideSolid(solid: Solid, p: Point3, margin: number): boolean {
  const [x, y, z] = p;
  if (solid.kind === "box") {
    const dx = x - solid.centre[0];
    const dz = z - solid.centre[2];
    const c = Math.cos(solid.yaw);
    const s = Math.sin(solid.yaw);
    return (
      Math.abs(dx * c + dz * s) <= solid.size[0] / 2 + margin &&
      Math.abs(y - solid.centre[1]) <= solid.size[1] / 2 + margin &&
      Math.abs(-dx * s + dz * c) <= solid.size[2] / 2 + margin
    );
  }
  if (solid.kind === "sector") {
    const r = Math.hypot(x, z);
    const grow = margin / Math.max(r, 1e-6);
    return (
      r >= solid.radii[0] - margin &&
      r <= solid.radii[1] + margin &&
      y >= solid.heights[0] - margin &&
      y <= solid.heights[1] + margin &&
      within(Math.atan2(z, x), solid.angles[0] - grow, solid.angles[1] + grow)
    );
  }
  const d: Point3 = [solid.to[0] - solid.from[0], solid.to[1] - solid.from[1], solid.to[2] - solid.from[2]];
  const lengthSquared = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const w: Point3 = [x - solid.from[0], y - solid.from[1], z - solid.from[2]];
  const t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / lengthSquared;
  const length = Math.sqrt(lengthSquared);
  if (t < -margin / length || t > 1 + margin / length) return false;
  const off: Point3 = [w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t];
  return Math.hypot(...off) <= solid.radius + margin;
}

type Bounds = { readonly low: Point3; readonly high: Point3 };

function boundsOf(points: readonly Point3[]): Bounds {
  let [lx, ly, lz] = [Infinity, Infinity, Infinity];
  let [hx, hy, hz] = [-Infinity, -Infinity, -Infinity];
  for (const [x, y, z] of points) {
    lx = Math.min(lx, x);
    ly = Math.min(ly, y);
    lz = Math.min(lz, z);
    hx = Math.max(hx, x);
    hy = Math.max(hy, y);
    hz = Math.max(hz, z);
  }
  return { low: [lx, ly, lz], high: [hx, hy, hz] };
}

function meet(a: Bounds, b: Bounds, margin: number): boolean {
  return (
    a.low[0] <= b.high[0] + margin &&
    b.low[0] <= a.high[0] + margin &&
    a.low[1] <= b.high[1] + margin &&
    b.low[1] <= a.high[1] + margin &&
    a.low[2] <= b.high[2] + margin &&
    b.low[2] <= a.high[2] + margin
  );
}

const pointBounds = (p: Point3): Bounds => ({ low: p, high: p });

/**
 * Checks the boards and the furniture against the rest of the model at points no further apart than `spacing` on each
 * solid (every edge and corner among them); it throws, so a room that breaks a rule never builds.
 */
export function checkRooms(spacing: number): void {
  for (const opening of openings) {
    const sill = courses[opening.course]?.bottom ?? 0;
    const head = courses[opening.course + opening.courses - 1]?.top ?? 0;
    for (const board of boards) {
      if (sill < board.top && head > board.bottom) throw new Error(`a board of storey ${board.storey} runs into the opening at ${opening.angle}`);
    }
  }
  const sampled = items.map((item) => {
    const solids = item.solids.map((solid) => {
      const points = solidPoints(solid, spacing);
      return { solid, points, bounds: boundsOf(points) };
    });
    return { item, solids, bounds: boundsOf(solids.flatMap(({ bounds }) => [bounds.low, bounds.high])) };
  });
  for (const { item, solids } of sampled) {
    const storey = storeys[item.storey];
    if (!storey) throw new Error(`item ${item.id} has no storey`);
    const name = `the ${storey.id} storey's ${item.kind} (item ${item.id})`;
    const hatch = item.storey > 0 ? hatches[item.storey - 1] : undefined;
    const fronts = openings
      .filter((opening) => storeyOf(opening)?.index === storey.index)
      .map((opening) => ({
        opening,
        span: openingSpan(opening),
        sill: opening.kind === "door" ? storey.floor : (courses[opening.course]?.bottom ?? 0) - 0.05,
        head: courses[opening.course + opening.courses - 1]?.top ?? 0,
      }));
    let sideOfPlane = 0;
    for (const { solid, points } of solids) {
      for (const [x, y, z] of points) {
        const r = Math.hypot(x, z);
        if (y < storey.floor + clearance.floor - 1e-9 || y > storey.ceiling - clearance.ceiling) throw new Error(`${name} leaves its storey`);
        if (inStairSpace(x, y, z)) throw new Error(`${name} stands in the stair's space`);
        if (!solid.intoWall && r > back + 1e-9) throw new Error(`${name} touches the wall`);
        if (r < weightTube.outer + clearance.tube) throw new Error(`${name} touches the weight tube`);
        if (hatch && r >= hatch.inner - 0.01 && within(Math.atan2(z, x), hatch.from - 0.01 / r, hatch.to + 0.01 / r)) throw new Error(`${name} stands over its floor's hatch`);
        const fromPlane = x * sectionNormal[0] + z * sectionNormal[1];
        if (Math.abs(fromPlane) < clearance.plane - 1e-9) throw new Error(`${name} stands within ${clearance.plane} m of the section plane`);
        if (sideOfPlane !== 0 && Math.sign(fromPlane) !== sideOfPlane) throw new Error(`${name} straddles the section plane`);
        sideOfPlane = Math.sign(fromPlane);
        for (const { opening, span, sill, head } of fronts) {
          if (r >= bore - 1 && y >= sill && y <= head && within(Math.atan2(z, x), span[0], span[1])) throw new Error(`${name} stands in front of the ${opening.kind} at ${opening.angle}`);
        }
      }
    }
  }
  const margin = clearance.between;
  sampled.forEach((a, i) => {
    for (const b of sampled.slice(i + 1)) {
      if (a.item.storey !== b.item.storey || !meet(a.bounds, b.bounds, margin)) continue;
      for (const one of a.solids) {
        for (const other of b.solids) {
          if (!meet(one.bounds, other.bounds, margin)) continue;
          const touches = (from: typeof one, into: typeof one) =>
            from.points.some((p) => meet(pointBounds(p), into.bounds, margin) && insideSolid(into.solid, p, margin));
          if (touches(one, other) || touches(other, one)) {
            throw new Error(`items ${a.item.id} (${a.item.kind}) and ${b.item.id} (${b.item.kind}) of storey ${a.item.storey} touch`);
          }
        }
      }
    }
  });
}

// Tens of thousands of points: the check runs where the model is built and checked (the static build, the server and the
// Node scripts), not in the visitor's browser.
if (typeof window === "undefined") checkRooms(0.05);
