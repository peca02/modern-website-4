import { deck, hatches, inStairSpace, pitchLine, stair, storeys, walkAt, walkingEye, walkLength, weightTube, within, wrapHalf } from "./interior.ts";
import { swellBearing } from "./sea.ts";
import {
  boundsOf,
  insidePolygon,
  insideShape,
  meet,
  outlinePoints,
  pointBounds,
  shapePoints,
  type Bounds,
  type Point3,
  type ProfilePoint,
  type Shape,
} from "./solids.ts";
import { bore, courses, focalPlane, joint, masonryTop, sectionNormal, towerRadius } from "./tower.ts";

/**
 * The top of the tower: the deck that closes the shaft, the gallery on its granite cornice with its railing, the
 * lantern (a bronze frame of sixteen sides, its glazing, a copper dome and its ventilator), and inside it the lens on
 * its pedestal with the clockwork that turns it and the lamp at its focus. Heights are metres above chart datum, plan
 * angles atan2(z, x) (tower.ts). The scene, the labels, the climb and the fallback drawings read this file.
 *
 * The lens is a first-order lens (focal length 920 mm) for Fl(3) W 15s: three bullseye panels side by side, each 60°
 * wide, so in a 15 s turn their beams pass 2.5 s apart and then leave 10 s dark; behind them a reflector of prisms
 * sends the light that falls backward back through the focus into the panels. Every ring is a prism whose profile
 * comes from closed formulas, turned round its panel's axis (the panels) or round the vertical axis (the reflector).
 *
 * Nothing here is placed by hand: sizes come from the tower (the masonry's top, the bore, the deck's hatch) and the
 * lens's prescription, and the module checks itself as it loads and throws, as interior.ts does.
 */

const degrees = Math.PI / 180;
/** Parts that meet stand this far apart, so no two faces coincide (rooms.ts keeps the same practice). */
const gap = 0.003;
/** Every face of a stone stands half the open joint inside its share, as the courses' do (tower.ts). */
const inset = joint / 2;
/** The steps in which curves are drawn into outlines and profiles. */
const arcStep = 2 * degrees;

/**
 * The plan angle the central bullseye faces while the light is unlit (phase 6 turns the lens from here): toward the
 * section's cut face, so the climb leaves through it into the view of the tower in section. From the lantern shot (the
 * south-east) the panel beside it faces the camera.
 */
const facing = Math.atan2(sectionNormal[1], sectionNormal[0]);

export type Material = "granite" | "bronze" | "copper" | "glass" | "brass" | "iron";

/** The schedule's groups, in the order they are built (lib/beats.ts build.lantern). */
export const lanternGroups = ["deck", "cornice", "railing", "frame", "glazing", "dome", "pedestal", "lens", "clockwork", "lamp"] as const;
export type LanternGroup = (typeof lanternGroups)[number];

/**
 * A part of the top: one piece that arrives on its own (lib/build.ts lanternArrival). `assembly` names the parts that
 * are fixed together, whose members may run into each other; parts of different assemblies stand at least `gap` apart.
 */
export type LanternPart = {
  readonly id: number;
  readonly group: LanternGroup;
  readonly kind: string;
  readonly material: Material;
  readonly assembly: string;
  /** Its place in its group's laying order: 0 first, 1 last; parts with the same order arrive together (the lens's glass: lensRingOrder). */
  readonly order: number;
  readonly shapes: readonly Shape[];
  /** A granite part's share of the masonry, from which its joints are drawn (the deck and the cornice). */
  readonly share?: MasonryShare;
};

/**
 * A stone's share: the lines its faces stand `inset` inside (radii from the axis, plan angles of its radial joints,
 * heights), and which of them are joints with other stone; the others face the air and carry no joint line.
 */
export type MasonryShare = {
  readonly radii: readonly [inner: number, outer: number];
  readonly angles?: readonly [from: number, to: number];
  readonly heights: readonly [bottom: number, top: number];
  readonly joints: { readonly inner: boolean; readonly outer: boolean; readonly sides: boolean; readonly bottom: boolean; readonly top: boolean };
};

type Draft = Omit<LanternPart, "id" | "order"> & { readonly rank: number };

const planAt = (radius: number, angle: number): ProfilePoint => [Math.cos(angle) * radius, Math.sin(angle) * radius];
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

// ---------------------------------------------------------------------------------------------------------------
// The deck
// ---------------------------------------------------------------------------------------------------------------

/** The deck's hatch, where the watch room's flight comes up through it (interior.ts: the last hatch is the deck's). */
const deckHatch = hatches[hatches.length - 1] ?? { from: 0, to: 0, inner: bore };

/**
 * The deck: granite in the last course's height inside the bore, flush with the masonry's top. A round centre stone
 * with the hole for the weight's cable, and radial slabs from it to the bore; over the hatch's span the slabs stop at
 * its inner edge, so the stair comes up through it along the wall.
 */
export const deckBuild = { hole: 0.08, centre: 0.5, hatchSlabs: 2, slabs: 6 } as const;

/** A slab's plan outline: an annular sector whose radial joints run parallel to their lines, `inset` inside its share. */
function slabOutline(inner: number, outer: number, from: number, to: number): ProfilePoint[] {
  const r0 = inner + inset;
  const r1 = outer - inset;
  const side = (r: number, edge: number, sign: 1 | -1) => edge + sign * Math.asin(inset / r);
  const arc = (r: number, a0: number, a1: number) => {
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / arcStep));
    return Array.from({ length: n + 1 }, (_, k) => planAt(r, a0 + ((a1 - a0) * k) / n));
  };
  return [...arc(r1, side(r1, from, 1), side(r1, to, -1)), ...arc(r0, side(r0, to, -1), side(r0, from, 1))];
}

function deckDrafts(): Draft[] {
  const heights = [deck.underside + inset, deck.top - inset] as const;
  const drafts: Draft[] = [
    {
      group: "deck",
      kind: "deck centre stone",
      material: "granite",
      assembly: "deck",
      rank: 0,
      shapes: [{ kind: "sector", radii: [deckBuild.hole, deckBuild.centre - inset], angles: [facing, facing + 2 * Math.PI], heights }],
      share: { radii: [deckBuild.hole, deckBuild.centre], heights: [deck.underside, deck.top], joints: { inner: false, outer: true, sides: false, bottom: false, top: false } },
    },
  ];
  const hatchSpan = deckHatch.to - deckHatch.from;
  const rest = 2 * Math.PI - hatchSpan;
  const slabs = [
    ...Array.from({ length: deckBuild.hatchSlabs }, (_, k) => ({
      from: deckHatch.from + (hatchSpan * k) / deckBuild.hatchSlabs,
      to: deckHatch.from + (hatchSpan * (k + 1)) / deckBuild.hatchSlabs,
      outer: deckHatch.inner,
    })),
    ...Array.from({ length: deckBuild.slabs }, (_, k) => ({
      from: deckHatch.to + (rest * k) / deckBuild.slabs,
      to: deckHatch.to + (rest * (k + 1)) / deckBuild.slabs,
      outer: bore,
    })),
  ].sort((a, b) => a.from - b.from);
  slabs.forEach((slab, k) => {
    drafts.push({
      group: "deck",
      kind: "deck slab",
      material: "granite",
      assembly: "deck",
      rank: k + 1,
      shapes: [{ kind: "prism", outline: slabOutline(deckBuild.centre, slab.outer, slab.from, slab.to), heights }],
      share: {
        radii: [deckBuild.centre, slab.outer],
        angles: [slab.from, slab.to],
        heights: [deck.underside, deck.top],
        // Over the hatch the slab's outer edge is the hatch's, open to the stair.
        joints: { inner: true, outer: slab.outer === bore, sides: true, bottom: false, top: false },
      },
    });
  });
  return drafts;
}

// ---------------------------------------------------------------------------------------------------------------
// The gallery: the cornice and the railing
// ---------------------------------------------------------------------------------------------------------------

/**
 * The cornice: the top two courses' height carried out from the tower's face on a cove to a fascia, so their tops with
 * the masonry's make the gallery's floor round the lantern. Its stones stand against the facing stones with an open
 * joint, in the same two courses, their radial joints half a stone apart from course to course.
 */
export const cornice = {
  bottom: courses[courses.length - 2]?.bottom ?? masonryTop,
  bed: courses[courses.length - 1]?.bottom ?? masonryTop,
  top: masonryTop,
  /** The flat under its foot, out from the face, the radius of its fascia, and the fascia's height. */
  soffit: 0.03,
  edge: 3.55,
  fascia: 0.15,
  stones: 16,
} as const;

/** The cornice's outer face at height y: a cove from its foot to under the fascia, then the fascia's upright face. */
export function corniceRadius(y: number): number {
  const foot = towerRadius(cornice.bottom) + cornice.soffit;
  const a = cornice.edge - foot;
  const b = cornice.top - cornice.fascia - cornice.bottom;
  const t = clamp((y - cornice.bottom) / b, 0, 1);
  return foot + a * (1 - Math.sqrt(1 - t * t));
}

/** The gallery: its floor (the masonry's and the cornice's tops) from the lantern's base out to the cornice's edge. */
export const gallery = { floor: masonryTop, edge: cornice.edge } as const;

function corniceDrafts(): Draft[] {
  const drafts: Draft[] = [];
  const span = (2 * Math.PI) / cornice.stones;
  [
    [cornice.bottom, cornice.bed, 0.5],
    [cornice.bed, cornice.top, 0],
  ].forEach(([bottom = 0, top = 0, offset = 0], course) => {
    const y0 = bottom + inset;
    const y1 = top - inset;
    const n = 16;
    const heights = Array.from({ length: n + 1 }, (_, k) => y0 + ((y1 - y0) * k) / n);
    const profile: ProfilePoint[] = [
      ...heights.map((y): ProfilePoint => [towerRadius(y) + joint, y]),
      ...[...heights].reverse().map((y): ProfilePoint => [corniceRadius(y), y]),
    ];
    const inner = towerRadius((y0 + y1) / 2) + joint;
    for (let k = 0; k < cornice.stones; k += 1) {
      const from = facing + (k + 0.5 + offset) * span;
      drafts.push({
        group: "cornice",
        kind: "cornice stone",
        material: "granite",
        assembly: "cornice",
        rank: course * cornice.stones + k,
        shapes: [{ kind: "revolved", profile, angles: [from + inset / inner, from + span - inset / inner] }],
        // Its inner joint is against the facing stones (seen on the gallery's floor), its foot under the cove.
        share: {
          radii: [towerRadius(top) + inset, cornice.edge],
          angles: [from, from + span],
          heights: [bottom, top],
          joints: { inner: true, outer: false, sides: true, bottom: true, top: course === 0 },
        },
      });
    }
  });
  return drafts;
}

/** The railing round the gallery's edge: square bronze stanchions, two rails and a handrail on top. */
export const railing = {
  radius: 3.42,
  stanchions: 32,
  stanchion: 0.04,
  /** Heights above the gallery's floor: the two rails' middles, and the top of the handrail. */
  rails: [0.36, 0.7],
  height: 1.05,
  rail: 0.014,
  handrail: 0.024,
} as const;

/** A ring of round bar: a circle's polygon turned round the axis. */
function hoop(radius: number, y: number, bar: number): Shape {
  const n = 12;
  const profile = Array.from({ length: n }, (_, k): ProfilePoint => [radius + bar * Math.cos((2 * Math.PI * k) / n), y + bar * Math.sin((2 * Math.PI * k) / n)]);
  return { kind: "revolved", profile, angles: [facing, facing + 2 * Math.PI] };
}

function railingDrafts(): Draft[] {
  const floor = gallery.floor;
  const handrailY = floor + railing.height - railing.handrail;
  const drafts: Draft[] = Array.from({ length: railing.stanchions }, (_, k) => {
    const angle = facing + ((k + 0.5) * 2 * Math.PI) / railing.stanchions;
    const [x, z] = planAt(railing.radius, angle);
    const height = handrailY - floor - gap;
    return {
      group: "railing" as const,
      kind: "stanchion",
      material: "bronze" as const,
      assembly: "railing",
      rank: k,
      shapes: [{ kind: "box" as const, centre: [x, floor + gap + height / 2, z] as const, size: [railing.stanchion, height, railing.stanchion] as const, yaw: angle }],
    };
  });
  [...railing.rails.map((h) => ({ y: floor + h, bar: railing.rail })), { y: handrailY, bar: railing.handrail }].forEach(({ y, bar }, k) => {
    drafts.push({ group: "railing", kind: k < railing.rails.length ? "rail" : "handrail", material: "bronze", assembly: "railing", rank: railing.stanchions + k, shapes: [hoop(railing.radius, y, bar)] });
  });
  return drafts;
}

// ---------------------------------------------------------------------------------------------------------------
// The lantern
// ---------------------------------------------------------------------------------------------------------------

/**
 * The lantern: sixteen sides of bronze. A base of bronze plates on the gallery's floor (one of them the door to the
 * gallery, on the lee side), the sill, a mullion at every corner and a glazing bar above the lens, the cornice, and
 * the glazing in its plane; then the copper dome on bronze ribs and the ball ventilator. Its base stands outside the
 * bore, so the stair comes up inside it along the wall.
 */
export const lantern = {
  sides: 16,
  /** Plan angle of the middle of a side: the central bullseye looks out through the middle of a pane. */
  turn: facing,
  /** The glazing's plane: from the axis to the middle of a side, and the panes' thickness. */
  glazing: 2.36,
  pane: 0.012,
  /** The base's plates stand this far inside the glazing's plane, this thick. */
  base: { inset: 0.025, thickness: 0.02 },
  sill: 46.0,
  /** The glazing bar between the tall panes the beams pass through and the upper panes. */
  bar: 48.72,
  head: 49.3,
  cornice: 0.16,
  mullion: { web: 0.024, depth: 0.09, cap: 0.07, capThickness: 0.012 },
  glazingBar: { web: 0.024, depth: 0.07, cap: 0.06 },
  dome: { radius: 2.48, height: 1.85, sheathing: 0.004, eaves: 0.05, ribs: 16, ribWidth: 0.04, ribDepth: 0.05 },
  ventilator: { neck: 0.22, neckHeight: 0.3, ball: 0.36, finial: 0.45 },
} as const;

const sideAngle = (2 * Math.PI) / lantern.sides;
const halfSide = Math.tan(sideAngle / 2);
/** The middle of side k and the corner after it. */
const sideNormal = (k: number) => lantern.turn + k * sideAngle;
const cornerAngle = (k: number) => lantern.turn + (k + 0.5) * sideAngle;

/** The plan angle the swell runs toward: the lantern's door faces it, out of the weather (sea.ts: bearings clockwise from north). */
const leeAngle = Math.atan2(-Math.cos(swellBearing), Math.sin(swellBearing));
/** The side whose base plate is the door: the one nearest the lee. */
export const lanternDoor = Array.from({ length: lantern.sides }, (_, k) => k).reduce((best, k) =>
  Math.abs(wrapHalf(sideNormal(k) - leeAngle)) < Math.abs(wrapHalf(sideNormal(best) - leeAngle)) ? k : best,
);

/** A box along side k: `inner` and `outer` from the axis at the side's middle, its length along the side, heights. */
function sideBox(k: number, inner: number, outer: number, length: number, y0: number, y1: number): Shape {
  const angle = sideNormal(k);
  const [x, z] = planAt((inner + outer) / 2, angle);
  return { kind: "box", centre: [x, (y0 + y1) / 2, z], size: [outer - inner, y1 - y0, length], yaw: angle };
}

/** A box on the corner after side k, square to its bisector: `inner` and `outer` from the axis along it, its width across. */
function cornerBox(k: number, inner: number, outer: number, width: number, y0: number, y1: number): Shape {
  const angle = cornerAngle(k);
  const [x, z] = planAt((inner + outer) / 2, angle);
  return { kind: "box", centre: [x, (y0 + y1) / 2, z], size: [outer - inner, y1 - y0, width], yaw: angle };
}

/** The dome's outer surface at parameter t (0 at the eaves, π/2 at the crown): radius and height. */
function domeAt(t: number, shrink: number): ProfilePoint {
  const { radius, height } = lantern.dome;
  return [(radius - shrink) * Math.cos(t), domeBase() + (height - shrink) * Math.sin(t)];
}

const domeBase = () => lantern.head + lantern.cornice + gap + lantern.dome.eaves - 0.01;
/** Where the dome springs: its inside is the half ellipse of its radius and height above this (scene/lantern/lampLight.ts). */
export const domeSpring = domeBase();
/** The dome's crown: where its sheathing meets the ventilator's neck. */
const domeTop = Math.acos((lantern.ventilator.neck - 0.02) / lantern.dome.radius);

function lanternDrafts(): Draft[] {
  const g = lantern.glazing;
  const corner = g / Math.cos(sideAngle / 2);
  const floor = gallery.floor + gap;
  const drafts: Draft[] = [];
  const frame = (kind: string, rank: number, shapes: Shape[]) => drafts.push({ group: "frame", kind, material: "bronze", assembly: "lantern frame", rank, shapes });
  // The base and the sill.
  const baseOuter = g - lantern.base.inset;
  const baseInner = baseOuter - lantern.base.thickness;
  for (let k = 0; k < lantern.sides; k += 1) {
    const length = 2 * baseOuter * halfSide + lantern.base.thickness;
    frame(k === lanternDoor ? "door" : "base plate", k, [sideBox(k, baseInner, baseOuter, length, floor, lantern.sill - 0.04)]);
  }
  for (let k = 0; k < lantern.sides; k += 1) frame("sill", lantern.sides + k, [sideBox(k, g - 0.07, g + 0.05, 2 * (g + 0.05) * halfSide, lantern.sill - 0.05, lantern.sill)]);
  // The mullions: a web in the glazing's plane and a cap outside over the panes' edges.
  const paneOuter = (g + lantern.pane / 2) / Math.cos(sideAngle / 2);
  const { web, depth, cap, capThickness } = lantern.mullion;
  for (let k = 0; k < lantern.sides; k += 1) {
    frame("mullion", 2 * lantern.sides + k, [
      cornerBox(k, corner - depth + 0.015, corner + 0.015, web, lantern.sill - 0.02, lantern.head + 0.02),
      cornerBox(k, paneOuter + gap, paneOuter + gap + capThickness, cap, lantern.sill, lantern.head),
    ]);
  }
  // The glazing bar and the cornice.
  const bar = lantern.glazingBar;
  for (let k = 0; k < lantern.sides; k += 1) {
    frame("glazing bar", 3 * lantern.sides + k, [
      sideBox(k, g - bar.depth + lantern.pane / 2, g + lantern.pane / 2, 2 * g * halfSide, lantern.bar - bar.web / 2, lantern.bar + bar.web / 2),
      sideBox(k, g + lantern.pane / 2 + gap, g + lantern.pane / 2 + gap + capThickness, 2 * (g + 0.02) * halfSide, lantern.bar - bar.cap / 2, lantern.bar + bar.cap / 2),
    ]);
  }
  for (let k = 0; k < lantern.sides; k += 1) {
    frame("cornice", 4 * lantern.sides + k, [sideBox(k, g - 0.08, g + 0.12, 2 * (g + 0.12) * halfSide, lantern.head, lantern.head + lantern.cornice)]);
  }
  // The panes: two tiers in each side, clear of the webs by `gap`.
  const end = (lantern.mullion.web / 2 + gap + (lantern.pane / 2) * Math.sin(sideAngle / 2)) / Math.cos(sideAngle / 2) + 0.001;
  const tiers = [
    [lantern.sill + gap, lantern.bar - bar.web / 2 - gap],
    [lantern.bar + bar.web / 2 + gap, lantern.head - gap],
  ] as const;
  tiers.forEach(([y0, y1], tier) => {
    for (let k = 0; k < lantern.sides; k += 1) {
      drafts.push({
        group: "glazing",
        kind: tier === 0 ? "pane" : "upper pane",
        material: "glass",
        assembly: `pane ${tier} ${k}`,
        rank: tier * lantern.sides + k,
        shapes: [sideBox(k, g - lantern.pane / 2, g + lantern.pane / 2, 2 * (g * halfSide - end), y0, y1)],
      });
    }
  });
  // The dome: eaves ring, copper sheathing, ribs, ventilator.
  const { dome, ventilator } = lantern;
  const eavesY = lantern.head + lantern.cornice + gap;
  const domeShape = (shrinkOuter: number, shrinkInner: number, from: number, to: number): Shape => {
    const n = Math.ceil((domeTop - 0) / (3 * degrees));
    const ts = Array.from({ length: n + 1 }, (_, k) => (domeTop * k) / n);
    return {
      kind: "revolved",
      profile: [...ts.map((t) => domeAt(t, shrinkOuter)), ...[...ts].reverse().map((t) => domeAt(t, shrinkInner))],
      angles: [from, to],
    };
  };
  const all = [facing, facing + 2 * Math.PI] as const;
  drafts.push({
    group: "dome",
    kind: "eaves ring",
    material: "bronze",
    assembly: "dome",
    rank: 0,
    shapes: [{ kind: "revolved", profile: [[dome.radius - 0.1, eavesY], [dome.radius, eavesY], [dome.radius, eavesY + dome.eaves], [dome.radius - 0.1, eavesY + dome.eaves]], angles: all }],
  });
  for (let k = 0; k < dome.ribs; k += 1) {
    const angle = cornerAngle(k);
    const half = dome.ribWidth / 2 / dome.radius;
    drafts.push({ group: "dome", kind: "rib", material: "bronze", assembly: "dome", rank: 1 + k, shapes: [domeShape(-dome.ribDepth, 0.002, angle - half, angle + half)] });
  }
  for (let k = 0; k < dome.ribs; k += 1) {
    drafts.push({ group: "dome", kind: "sheathing", material: "copper", assembly: "dome", rank: 1 + dome.ribs + k, shapes: [domeShape(0, dome.sheathing, cornerAngle(k - 1), cornerAngle(k))] });
  }
  const [, crownY] = domeAt(domeTop, 0);
  const neckTop = crownY + ventilator.neckHeight;
  const ballY = neckTop + ventilator.ball * 0.92;
  const ball = Array.from({ length: 24 }, (_, k): ProfilePoint => {
    const a = -Math.PI / 2 + (Math.PI * k) / 23;
    return [Math.max(0, ventilator.ball * Math.cos(a)), ballY + ventilator.ball * Math.sin(a)];
  });
  drafts.push({
    group: "dome",
    kind: "ventilator",
    material: "copper",
    assembly: "dome",
    rank: 1 + 2 * dome.ribs,
    shapes: [
      { kind: "cylinder", from: [0, crownY - 0.03, 0], to: [0, neckTop, 0], radius: ventilator.neck },
      { kind: "revolved", profile: ball, angles: all },
      { kind: "cylinder", from: [0, ballY + ventilator.ball - 0.02, 0], to: [0, ballY + ventilator.ball + ventilator.finial, 0], radius: 0.015 },
    ],
  });
  return drafts;
}

// ---------------------------------------------------------------------------------------------------------------
// The lens
// ---------------------------------------------------------------------------------------------------------------

/**
 * The lens's prescription. The front: three bullseye panels, each a plano-convex bullseye with refracting rings round
 * it out to the belt's angle, then catadioptric rings to the top and bottom limits, all concentric round the panel's
 * horizontal axis through the focus and cut to the panel's 60°. The back: rings of reflecting prisms round the vertical
 * axis that send the light back through the focus. Six bronze astragals part the six sections; a base ring carries the
 * glass on the carriage and a crown ring closes it above.
 */
export const lens = {
  focus: focalPlane,
  focalLength: 0.92,
  /** Crown glass: its refractive index at the design wavelength and its Abbe number (for the glass shader's dispersion). */
  index: 1.51,
  abbe: 58,
  facing,
  panels: 3,
  panelWidth: 60 * degrees,
  /** Seconds a turn takes once lit (phase 6): the panels' beams pass 2.5 s apart, then 10 s dark. */
  turn: 15,
  /**
   * The light's nominal range in nautical miles, the notation's 24M: how far its flashes carry by night in air of 10
   * nautical miles' meteorological visibility, set by the lamp's intensity through the panels. It is not the
   * geographic range (lib/lighthouse/tower.ts geographicRange), which the earth's curve sets and the readings give.
   */
  nominalRange: 24,
  /** Elevations from the focus that the glass reaches, and the belt's half-angle round each panel's axis. */
  top: 62 * degrees,
  bottom: -50 * degrees,
  belt: 28 * degrees,
  /** The catadioptric rings' front faces lean back from the upright by this, so none shades the one below. */
  lean: 25 * degrees,
  bullseye: { radius: 0.17, thickness: 0.1 },
  refractingRings: 6,
  catadioptricRings: 12,
  backRings: 38,
  /** A refracting ring's thin edge. */
  thin: 0.012,
  astragal: 0.022,
} as const;

/** The six sections: three bullseye panels (their axes at facing − 60°, facing and facing + 60°), then the back's three. */
export type LensSection = { readonly index: number; readonly kind: "panel" | "back"; readonly centre: number; readonly from: number; readonly to: number };
export const lensSections: readonly LensSection[] = Array.from({ length: 6 }, (_, index) => {
  const centre = facing + (index - 1) * lens.panelWidth;
  return { index, kind: index < lens.panels ? "panel" : "back", centre, from: centre - lens.panelWidth / 2, to: centre + lens.panelWidth / 2 };
});

export type LensZone = "bullseye" | "refracting" | "catadioptric" | "back";

/**
 * A ring of the lens. Its profile is a closed polygon relative to the focus: (x along the panel's axis, ρ from it) for
 * the front's rings, (r from the vertical axis, y) for the back's. `band` is the angular band of rays from the focus it
 * takes: from the panel's axis in front, from the horizontal behind. Every ring lies inside its band, and the bands
 * follow one another without a gap, so each ray from the focus meets one ring.
 */
export type LensRing = {
  readonly id: number;
  readonly zone: LensZone;
  /** Its place outward from the belt (0 for the bullseye), shared by rings that take the same angles. */
  readonly stage: number;
  readonly band: readonly [number, number];
  readonly profile: readonly ProfilePoint[];
};

const f = lens.focalLength;
const n = lens.index;
const critical = Math.asin(1 / n);

/** The tilt of a refracting ring's outer facet from the upright, for the ray at angle θ from the axis entering its flat inner face. */
function facetTilt(theta: number): number {
  const inside = Math.asin(Math.sin(theta) / n);
  return Math.atan2(n * Math.sin(inside), n * Math.cos(inside) - 1);
}

/** The bullseye: a plano-convex lens, flat toward the focus, its spherical front collimating the focus's light. */
const bullseyeSphere = (n - 1) * (f + lens.bullseye.thickness / n);
const bullseyeFront = (rho: number) => f + lens.bullseye.thickness - (bullseyeSphere - Math.sqrt(bullseyeSphere * bullseyeSphere - rho * rho));

/** Shrinks a convex polygon by `d` on every side (each edge moved in, its neighbours' lines met again). */
function shrink(polygon: readonly ProfilePoint[], d: number): ProfilePoint[] {
  const count = polygon.length;
  let area = 0;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % count] ?? a;
    area += a[0] * b[1] - b[0] * a[1];
  });
  const sign = area > 0 ? 1 : -1;
  const lines = polygon.map((a, i) => {
    const b = polygon[(i + 1) % count] ?? a;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // The inward normal of a counter-clockwise polygon's edge is its direction turned a quarter to the left.
    const nx = (-sign * (b[1] - a[1])) / length;
    const ny = (sign * (b[0] - a[0])) / length;
    return { px: a[0] + nx * d, py: a[1] + ny * d, dx: b[0] - a[0], dy: b[1] - a[1] };
  });
  return lines.map((line, i) => {
    const previous = lines[(i + count - 1) % count] ?? line;
    const det = previous.dx * line.dy - previous.dy * line.dx;
    const t = ((line.px - previous.px) * line.dy - (line.py - previous.py) * line.dx) / det;
    return [previous.px + previous.dx * t, previous.py + previous.dy * t];
  });
}

/** Half the gap between neighbouring rings: each ring's profile is shrunk by this. */
const ringGap = gap / 2;

/**
 * The catadioptric prisms' front faces meet the rays' band edges on a line through the belt's edge on the bullseye's
 * plane, leaning back by `lean`: at angle φ from the axis it stands this far from the focus.
 */
const leanReach = (f / Math.cos(lens.belt)) * Math.cos(lens.belt - lens.lean);
const catadioptricReach = (phi: number) => leanReach / Math.cos(phi - lens.lean);
/** The back's prisms stand on a sphere round the focus out to `lean`, then on the same leaning line. */
const backReach = (elevation: number) => leanReach / Math.cos(Math.max(0, Math.abs(elevation) - lens.lean));

export const lensRings: readonly LensRing[] = (() => {
  const rings: Omit<LensRing, "id">[] = [];
  const { radius } = lens.bullseye;
  // The bullseye: flat inner face, spherical front, the axis its last side.
  const capSteps = 8;
  const top = radius - ringGap;
  rings.push({
    zone: "bullseye",
    stage: 0,
    band: [0, Math.atan2(radius, f)],
    profile: [[f, 0], [f, top], ...Array.from({ length: capSteps + 1 }, (_, k): ProfilePoint => {
      const rho = top * (1 - k / capSteps);
      return [bullseyeFront(rho), rho];
    })],
  });
  // Refracting rings: flat inner face on the bullseye's plane, the outer facet tilted to send the middle ray out level.
  const beltRho = f * Math.tan(lens.belt);
  const height = (beltRho - radius) / lens.refractingRings;
  for (let k = 0; k < lens.refractingRings; k += 1) {
    const a = radius + k * height;
    const b = a + height;
    const tilt = Math.tan(facetTilt(Math.atan2((a + b) / 2, f)));
    const facet = (rho: number) => f + lens.thin + (b - rho) * tilt;
    const a1 = a + ringGap;
    const b1 = b - ringGap;
    rings.push({ zone: "refracting", stage: 1 + k, band: [Math.atan2(a, f), Math.atan2(b, f)], profile: [[f, a1], [f, b1], [facet(b1), b1], [facet(a1), a1]] });
  }
  // Catadioptric rings: the ray from the focus enters square to the inner face, is reflected by the outer face and
  // leaves level through the upright front face.
  const step = (lens.top - lens.belt) / lens.catadioptricRings;
  for (let k = 0; k < lens.catadioptricRings; k += 1) {
    const phi0 = lens.belt + k * step;
    const phi1 = phi0 + step;
    const theta = (phi0 + phi1) / 2;
    const reach = catadioptricReach(phi0);
    const low: ProfilePoint = [reach * Math.cos(phi0), reach * Math.sin(phi0)];
    const face = reach * Math.cos(phi0 - theta);
    const high: ProfilePoint = [(face / Math.cos(phi1 - theta)) * Math.cos(phi1), (face / Math.cos(phi1 - theta)) * Math.sin(phi1)];
    const apex: ProfilePoint = [low[0], high[1] + (low[0] - high[0]) * Math.tan(theta / 2)];
    rings.push({ zone: "catadioptric", stage: 1 + lens.refractingRings + k, band: [phi0, phi1], profile: shrink([low, high, apex], ringGap) });
  }
  // The back's reflecting prisms: the inner face square to the middle ray, the two outer faces at 45° to it.
  const backStep = (lens.top - lens.bottom) / lens.backRings;
  for (let k = 0; k < lens.backRings; k += 1) {
    const e0 = lens.bottom + k * backStep;
    const e1 = e0 + backStep;
    const middle = (e0 + e1) / 2;
    const face = backReach(middle);
    const edge = face / Math.cos(backStep / 2);
    const apex = face + face * Math.tan(backStep / 2);
    const at = (s: number, e: number): ProfilePoint => [s * Math.cos(e), s * Math.sin(e)];
    // The stage follows the angle from the belt, so the back's rings arrive with the front's at the same angle.
    const off = Math.abs(middle);
    const frontStage = off < Math.atan2(radius, f) ? 0 : off < lens.belt ? 1 + Math.min(lens.refractingRings - 1, Math.floor((f * Math.tan(off) - radius) / height)) : 1 + lens.refractingRings + Math.min(lens.catadioptricRings - 1, Math.floor((off - lens.belt) / step));
    rings.push({ zone: "back", stage: frontStage, band: [e0, e1], profile: shrink([at(edge, e0), at(apex, middle), at(edge, e1)], ringGap) });
  }
  return rings.map((ring, id) => ({ id, ...ring }));
})();

/** The last stage: the outermost rings. */
export const lensStages = 1 + lens.refractingRings + lens.catadioptricRings;

/**
 * The glass stands between two levels relative to the focus: the back's lowest prism and the highest ring's top. The
 * front's rings are cut on the lower level as a target is by its frame, so the outer rings show only in its corners.
 */
const glassLevels = (() => {
  let low = 0;
  let high = 0;
  for (const ring of lensRings) {
    for (const [, v] of ring.profile) {
      if (ring.zone === "back") low = Math.min(low, v);
      high = Math.max(high, v);
    }
  }
  return { low, high };
})();

/** Distance from a joint plane (the vertical plane through the axis at `angle`), positive toward greater plan angles. */
const across = (x: number, z: number, angle: number) => -x * Math.sin(angle) + z * Math.cos(angle);

/** Each ring stops this far from a joint plane: the astragal's half-thickness and the gap. */
const jointClear = lens.astragal / 2 + gap + 0.001;

/** A plane bounding a section's glass, relative to the focus: the glass keeps the side where normal · p ≥ offset. */
export type GlassBound = { readonly normal: Point3; readonly offset: number };

/** The four planes that bound a section's share of the lens: its two joint planes, each moved in by jointClear, and the glass's two levels. */
export function glassBounds(section: LensSection): readonly GlassBound[] {
  return [
    { normal: [-Math.sin(section.from), 0, Math.cos(section.from)], offset: jointClear },
    { normal: [Math.sin(section.to), 0, -Math.cos(section.to)], offset: jointClear },
    { normal: [0, 1, 0], offset: glassLevels.low },
    { normal: [0, -1, 0], offset: -glassLevels.high },
  ];
}

const sectionBounds = lensSections.map(glassBounds);

/** Whether a point relative to the focus lies in a section's share of the lens, grown by `margin`: in front of the axis and inside its glassBounds. */
function inSection(section: LensSection, x: number, y: number, z: number, margin: number): boolean {
  if (x * Math.cos(section.centre) + z * Math.sin(section.centre) <= 0) return false;
  return (sectionBounds[section.index] ?? glassBounds(section)).every(({ normal, offset }) => normal[0] * x + normal[1] * y + normal[2] * z >= offset - margin);
}

/** A ring's profile coordinates of a point relative to the focus, in a section: (x, ρ) round the panel's axis, or (r, y). */
function ringCoordinates(ring: LensRing, section: LensSection, x: number, y: number, z: number): ProfilePoint {
  if (ring.zone === "back") return [Math.hypot(x, z), y];
  const along = x * Math.cos(section.centre) + z * Math.sin(section.centre);
  const side = across(x, z, section.centre);
  return [along, Math.hypot(side, y)];
}

/** The rings that belong in a section: the front's in the panels, the back's behind. */
export function ringsOf(section: LensSection): readonly LensRing[] {
  return lensRings.filter((ring) => (ring.zone === "back") === (section.kind === "back"));
}

/** Whether a world point lies inside a ring's glass in a section, grown by `margin`. */
export function insideRing(ring: LensRing, section: LensSection, p: Point3, margin: number): boolean {
  const x = p[0];
  const y = p[1] - lens.focus;
  const z = p[2];
  if (!inSection(section, x, y, z, margin)) return false;
  const [u, v] = ringCoordinates(ring, section, x, y, z);
  return insidePolygon(ring.profile, u, v, margin);
}

/** Points on a ring's glass in a section, no further apart than `spacing` (its outline turned through the section, kept where it lies in it). */
export function ringPoints(ring: LensRing, section: LensSection, spacing: number): Point3[] {
  const outline = outlinePoints(ring.profile, spacing);
  const points: Point3[] = [];
  if (ring.zone === "back") {
    const reach = Math.max(...ring.profile.map((p) => p[0]));
    const count = Math.ceil(((section.to - section.from) * reach) / spacing);
    for (let k = 0; k <= count; k += 1) {
      const angle = section.from + ((section.to - section.from) * k) / count;
      for (const [r, y] of outline) {
        const x = r * Math.cos(angle);
        const z = r * Math.sin(angle);
        if (inSection(section, x, y, z, 0)) points.push([x, y + lens.focus, z]);
      }
    }
    return points;
  }
  const reach = Math.max(...ring.profile.map((p) => p[1]));
  const count = Math.max(24, Math.ceil((2 * Math.PI * reach) / spacing));
  const c = Math.cos(section.centre);
  const s = Math.sin(section.centre);
  for (let k = 0; k < count; k += 1) {
    const psi = (2 * Math.PI * k) / count;
    for (const [along, rho] of outline) {
      const side = rho * Math.cos(psi);
      const y = rho * Math.sin(psi);
      const x = along * c - side * s;
      const z = along * s + side * c;
      if (inSection(section, x, y, z, 0)) points.push([x, y + lens.focus, z]);
    }
  }
  return points;
}

/** Where the ray from the origin at `angle` (in a profile's plane) passes through a polygon: its entry and exit distances. */
function rayThrough(polygon: readonly ProfilePoint[], angle: number): readonly [number, number] | undefined {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const hits: number[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] ?? a;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const det = dx * -ey - dy * -ex;
    if (Math.abs(det) < 1e-12) return;
    const t = (a[0] * -ey - a[1] * -ex) / det;
    const u = (dx * a[1] - dy * a[0]) / det;
    // A ray through a corner meets both its edges; the tolerance keeps rounding from losing both.
    if (t >= 0 && u >= -1e-9 && u <= 1 + 1e-9) hits.push(t);
  });
  if (hits.length < 2) return undefined;
  return [Math.min(...hits), Math.max(...hits)];
}

/** The glass a ray from the focus meets in a section, at plan angle `angle` and `elevation`: the ring and its span along the ray. */
function glassAlong(section: LensSection, angle: number, elevation: number): readonly [number, number] | undefined {
  if (section.kind === "back") {
    const ring = lensRings.find((r) => r.zone === "back" && elevation >= r.band[0] && elevation <= r.band[1]);
    return ring ? rayThrough(ring.profile, elevation) : undefined;
  }
  const theta = Math.acos(clamp(Math.cos(elevation) * Math.cos(angle - section.centre), -1, 1));
  const ring = lensRings.find((r) => r.zone !== "back" && theta >= r.band[0] && theta <= r.band[1]);
  return ring ? rayThrough(ring.profile, theta) : undefined;
}

/** The lens's bronze frame: the base ring on the carriage under the glass, the crown ring over it, and the astragals. */
export const lensFrame = {
  base: { radii: [0.6, 0.86] as const, heights: [lens.focus + glassLevels.low - gap - 0.06, lens.focus + glassLevels.low - gap] as const },
  crown: { radii: [0.5, 0.74] as const, heights: [lens.focus + glassLevels.high + gap, lens.focus + glassLevels.high + gap + 0.05] as const },
} as const;

/** The lower convex hull of points sorted by x (Andrew's monotone chain): the indices of its corners, left to right. */
function lowerHull(points: readonly ProfilePoint[]): number[] {
  const chain: number[] = [];
  points.forEach((p, i) => {
    for (;;) {
      const a = points[chain[chain.length - 2] ?? -1];
      const b = points[chain[chain.length - 1] ?? -1];
      if (!a || !b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
      chain.pop();
    }
    chain.push(i);
  });
  return chain;
}

/** A polygon clipped to the band low ≤ y ≤ high (Sutherland–Hodgman, one level after the other). */
function clipToBand(polygon: readonly ProfilePoint[], low: number, high: number): ProfilePoint[] {
  const clip = (points: readonly ProfilePoint[], keep: (y: number) => boolean, level: number) => {
    const out: ProfilePoint[] = [];
    points.forEach((b, i) => {
      const a = points[(i + points.length - 1) % points.length] ?? b;
      const crossing = (): ProfilePoint => [a[0] + ((b[0] - a[0]) * (level - a[1])) / (b[1] - a[1]), level];
      if (keep(b[1])) {
        if (!keep(a[1])) out.push(crossing());
        out.push(b);
      } else if (keep(a[1])) out.push(crossing());
    });
    return out;
  };
  return clip(clip(polygon, (y) => y >= low, low), (y) => y <= high, high);
}

/**
 * An astragal's outline in its joint's half-plane: the glass either side of it from the base ring to the crown ring,
 * with a margin. Every ring's section steps in and out, so the outline follows the glass's envelope instead: inside,
 * the lower convex hull of the glass's near face in (elevation, distance from the focus); outside, the convex hull of
 * its far face. Both pass the rings' corners without steps
 * and stay clear of all the glass.
 */
function astragalOutline(joint: number): ProfilePoint[] {
  const sides = lensSections.filter((section) => Math.abs(wrapHalf(section.from - joint)) < 1e-9 || Math.abs(wrapHalf(section.to - joint)) < 1e-9);
  const baseY = (lensFrame.base.heights[0] + lensFrame.base.heights[1]) / 2;
  const crownY = (lensFrame.crown.heights[0] + lensFrame.crown.heights[1]) / 2;
  const toPlane = (e: number, d: number): ProfilePoint => [d * Math.cos(e), lens.focus + d * Math.sin(e)];
  const near: ProfilePoint[] = [];
  const far: ProfilePoint[] = [];
  // The glass ends jointClear off the plane, where a panel's rings already stand a little otherwise: a panel is sampled to
  // 2° into its own side; the back's rings are the same at every plan angle.
  const samples = sides.flatMap((section) => {
    if (section.kind === "back") return [{ section, angle: joint }];
    const inward = Math.abs(wrapHalf(section.from - joint)) < 1e-9 ? 1 : -1;
    return [0, 1, 2].map((k) => ({ section, angle: joint + inward * k * degrees }));
  });
  const count = Math.ceil((lens.top - lens.bottom) / (0.2 * degrees));
  for (let k = 0; k <= count; k += 1) {
    const e = lens.bottom + ((lens.top - lens.bottom) * k) / count;
    const spans = samples.map(({ section, angle }) => glassAlong(section, angle, e)).filter((span): span is readonly [number, number] => span !== undefined);
    if (spans.length === 0) continue;
    near.push([e, Math.min(...spans.map((s) => s[0])) - 0.008]);
    far.push(toPlane(e, Math.max(...spans.map((s) => s[1])) + 0.01));
  }
  // The hull is straight in (elevation, distance), so a span of it is drawn in the plane as the arc it is, a degree a point.
  const inner: ProfilePoint[] = [];
  const corners = lowerHull(near);
  corners.forEach((i, k) => {
    const [e0, d0] = near[i] ?? [0, f];
    const [e1, d1] = near[corners[k + 1] ?? i] ?? [e0, d0];
    const steps = Math.max(1, Math.ceil((e1 - e0) / degrees));
    for (let s = 0; s < steps; s += 1) inner.push(toPlane(e0 + ((e1 - e0) * s) / steps, d0 + ((d1 - d0) * s) / steps));
  });
  // The far face's hull, on the side away from the focus: the upper chain across the chord between its two ends.
  const [first = [f, baseY], last = [f, crownY]] = [far[0], far[far.length - 1]];
  const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const along: ProfilePoint = [(last[0] - first[0]) / length, (last[1] - first[1]) / length];
  const awaySign = -along[1] * (0 - first[0]) + along[0] * (lens.focus - first[1]) > 0 ? -1 : 1;
  const frame = (p: ProfilePoint): ProfilePoint => [(p[0] - first[0]) * along[0] + (p[1] - first[1]) * along[1], awaySign * (-(p[0] - first[0]) * along[1] + (p[1] - first[1]) * along[0])];
  const sorted = far.map((p) => ({ p, q: frame(p) })).sort((a, b) => a.q[0] - b.q[0]);
  const upper = lowerHull(sorted.map(({ q }) => [q[0], -q[1]])).map((i) => sorted[i]?.p ?? first);
  const [innerFirst = first, innerLast = last] = [inner[0], inner[inner.length - 1]];
  const [outerFirst = first, outerLast = last] = [upper[0], upper[upper.length - 1]];
  const below = baseY - 1;
  const above = crownY + 1;
  return clipToBand([[innerFirst[0], below], ...inner, [innerLast[0], above], [outerLast[0], above], ...[...upper].reverse(), [outerFirst[0], below]], baseY, crownY);
}

function lensDrafts(): Draft[] {
  const drafts: Draft[] = [];
  const all = [facing, facing + 2 * Math.PI] as const;
  drafts.push({ group: "lens", kind: "lens base ring", material: "bronze", assembly: "lens frame", rank: -2, shapes: [{ kind: "sector", radii: lensFrame.base.radii, angles: all, heights: lensFrame.base.heights }] });
  lensSections.forEach((section) => {
    drafts.push({ group: "lens", kind: "astragal", material: "bronze", assembly: "lens frame", rank: -1, shapes: [{ kind: "slab", outline: astragalOutline(section.from), angle: section.from, thickness: lens.astragal }] });
  });
  drafts.push({ group: "lens", kind: "crown ring", material: "bronze", assembly: "lens frame", rank: lensStages, shapes: [{ kind: "sector", radii: lensFrame.crown.radii, angles: all, heights: lensFrame.crown.heights }] });
  return drafts;
}

// ---------------------------------------------------------------------------------------------------------------
// The pedestal, the clockwork and the lamp
// ---------------------------------------------------------------------------------------------------------------

/**
 * The lamp at the focus: its flame, where the light comes from, and under it the top of its brass burner, which shades
 * what lies below the flame (scene/lantern/lampLight.ts).
 */
export const lamp = {
  focus: [0, focalPlane, 0] as const,
  flame: { radius: 0.045, height: 0.09 },
  burner: { top: focalPlane - 0.055, radius: 0.065 },
} as const;

/**
 * Under the lens: a cast-iron pedestal (a base plate on the deck, six columns and a table) whose table carries the
 * lens on bronze rollers under its base ring, with a stand for the lamp across the table's middle; inside it the brass
 * clockwork, whose drum holds the weight's cable over the axis, its train ending in a flyball governor on top and a
 * shaft that drives the lens's base ring; the crank winds the drum. The lamp stands at the focus.
 */
export const pedestal = { plate: [0.5, 0.82] as const, plateThickness: 0.04, columns: 6, column: 0.035, columnRadius: 0.72, table: [0.58, 0.84] as const, tableThickness: 0.05, rollers: 16, roller: 0.018 } as const;

/** The clockwork's frame axes in plan: its axles run along `u`, a quarter turn from the facing; `w` is across them. */
const axleAngle = facing + Math.PI / 2;
function framePoint(u: number, w: number, y: number): Point3 {
  return [u * Math.cos(axleAngle) + w * Math.cos(facing), y, u * Math.sin(axleAngle) + w * Math.sin(facing)];
}

export const clockwork = {
  /** The frame's two plates, their middle planes at ±plates along the axles. */
  plates: 0.24,
  plateThickness: 0.02,
  plateWidth: 0.6,
  plateHeight: 0.9,
  /** The drum: its axle sits across from the axis by its radius, so the cable leaves it over the axis. */
  drum: { radius: 0.13, length: 0.4, height: 0.3 },
  wheel: 0.22,
  cable: 0.012,
} as const;

const plateBottom = deck.top + gap + pedestal.plateThickness + gap;
/** Where the weight's cable leaves the drum, over the axis: from here it hangs through the deck's hole into the tube. */
export const cableTop = plateBottom + clockwork.drum.height;

/**
 * The clockwork's weight: a cast-iron cylinder with chamfered ends and an eye boss on top, hanging on the drum's cable
 * on the axis inside the weight tube, a few centimetres clear of its bore. Run down it rests on the entrance floor at
 * the tube's foot; wound full it hangs just under the deck. Its 0.5 t over the drum drives the train for the hours
 * between windings.
 */
export const weight = {
  radius: 0.15,
  length: 1.0,
  chamfer: 0.02,
  eye: { radius: 0.035, height: 0.06 },
  /** Cast iron, kg per cubic metre. */
  density: 7200,
  /** Its bottom run down, and its top wound full. */
  rest: weightTube.bottom + gap,
  highest: deck.underside - 0.12,
} as const;

/** The weight's height from its bottom to the top of its eye, where the cable is made fast. */
export const weightHeight = weight.length + weight.eye.height;

/** Its mass in kilograms: the cylinder less its chamfers, and the eye. */
export const weightMass = (() => {
  const { radius: r, length, chamfer: c, eye, density } = weight;
  const cone = (Math.PI * c * (r * r + r * (r - c) + (r - c) * (r - c))) / 3;
  return density * (Math.PI * r * r * (length - 2 * c) + 2 * cone + Math.PI * eye.radius * eye.radius * eye.height);
})();

/** The weight's outline turned round the axis, (radius, height above its bottom), closed along the axis. */
export const weightProfile: readonly ProfilePoint[] = [
  [0, 0],
  [weight.radius - weight.chamfer, 0],
  [weight.radius, weight.chamfer],
  [weight.radius, weight.length - weight.chamfer],
  [weight.radius - weight.chamfer, weight.length],
  [weight.eye.radius, weight.length],
  [weight.eye.radius, weightHeight],
  [0, weightHeight],
];

/** The cable's radius: it hangs from cableTop through the deck's hole to the weight's eye. */
export const cableRadius = clockwork.cable / 2;

/**
 * The weight's bottom at a winding (0 run down to 100 full): the drum takes up the cable evenly, so it rises in
 * proportion. The scene and anything that follows it read this one function.
 */
export function weightAt(wound: number): number {
  const share = clamp(wound / 100, 0, 1);
  return weight.rest + (weight.highest - weightHeight - weight.rest) * share;
}

/** The weight hangs clear inside the tube at every winding, and its cable passes through the deck's hole. */
function checkWeight(): void {
  if (weight.radius + 0.02 > weightTube.inner) throw new Error("the weight stands within 2 cm of the weight tube's bore");
  if (weight.eye.radius >= weight.radius - weight.chamfer) throw new Error("the weight's eye is wider than its top");
  if (weight.rest < weightTube.bottom) throw new Error("the weight rests below the weight tube's foot");
  if (weight.highest > weightTube.top) throw new Error("the wound weight rises out of the weight tube");
  if (weightAt(100) <= weight.rest + 1) throw new Error("the weight has no travel");
  if (cableRadius + gap > deckBuild.hole) throw new Error("the weight's cable does not pass through the deck's hole");
  if (cableTop <= deck.top) throw new Error("the cable leaves the drum below the deck");
}

checkWeight();

function machineDrafts(): Draft[] {
  const drafts: Draft[] = [];
  const all = [facing, facing + 2 * Math.PI] as const;
  const tableTop = lensFrame.base.heights[0] - gap - 2 * pedestal.roller - gap;
  const plateTop = deck.top + gap + pedestal.plateThickness;
  // The pedestal.
  const iron = (kind: string, rank: number, shapes: Shape[]) => drafts.push({ group: "pedestal", kind, material: "iron", assembly: "pedestal", rank, shapes });
  iron("pedestal plate", 0, [{ kind: "sector", radii: pedestal.plate, angles: all, heights: [deck.top + gap, plateTop] }]);
  for (let k = 0; k < pedestal.columns; k += 1) {
    const [x, z] = planAt(pedestal.columnRadius, facing + Math.PI / pedestal.columns + (k * 2 * Math.PI) / pedestal.columns);
    iron("pedestal column", 1 + k, [{ kind: "cylinder", from: [x, plateTop - 0.005, z], to: [x, tableTop - pedestal.tableThickness + 0.005, z], radius: pedestal.column }]);
  }
  iron("pedestal table", 1 + pedestal.columns, [{ kind: "sector", radii: pedestal.table, angles: all, heights: [tableTop - pedestal.tableThickness, tableTop] }]);
  // The lamp's stand: three arms from the table to a boss on the axis, clear of the drive shaft.
  const stand = [30, 150, 210].map((a) => facing + a * degrees);
  iron("lamp stand", 2 + pedestal.columns, [
    ...stand.map((angle): Shape => {
      const [x, z] = planAt(0.33, angle);
      return { kind: "box", centre: [x, tableTop - 0.02, z], size: [0.56, 0.04, 0.04], yaw: angle };
    }),
    { kind: "cylinder", from: [0, tableTop - 0.05, 0], to: [0, tableTop + 0.01, 0], radius: 0.07 },
  ]);
  // The rollers turn with the lens: bronze, between the table and the base ring.
  const rollerY = tableTop + gap + pedestal.roller;
  for (let k = 0; k < pedestal.rollers; k += 1) {
    const angle = facing + ((k + 0.5) * 2 * Math.PI) / pedestal.rollers;
    const [x0, z0] = planAt(0.66, angle);
    const [x1, z1] = planAt(0.78, angle);
    drafts.push({ group: "pedestal", kind: "roller", material: "bronze", assembly: `roller ${k}`, rank: 3 + pedestal.columns + k, shapes: [{ kind: "cylinder", from: [x0, rollerY, z0], to: [x1, rollerY, z1], radius: pedestal.roller }] });
  }
  // The clockwork.
  const brass = (kind: string, rank: number, shapes: Shape[], assembly = "clockwork") => drafts.push({ group: "clockwork", kind, material: "brass", assembly, rank, shapes });
  const { plates, plateThickness, plateWidth, plateHeight, drum, wheel } = clockwork;
  const box = (u: number, w: number, y: number, size: Point3): Shape => ({ kind: "box", centre: framePoint(u, w, y), size, yaw: axleAngle });
  const axle = (w: number, y: number, from: number, to: number, radius: number): Shape => ({ kind: "cylinder", from: framePoint(from, w, y), to: framePoint(to, w, y), radius });
  const topY = plateBottom + plateHeight;
  brass("frame", 0, [
    box(-plates, 0, plateBottom + plateHeight / 2, [plateThickness, plateHeight, plateWidth]),
    box(plates, 0, plateBottom + plateHeight / 2, [plateThickness, plateHeight, plateWidth]),
    box(0, 0, topY - 0.015, [2 * plates + plateThickness, 0.03, 0.06]),
    ...[-1, 1].flatMap((side) => [axle(side * (plateWidth / 2 - 0.03), plateBottom + 0.06, -plates, plates, 0.012), axle(side * (plateWidth / 2 - 0.03), topY - 0.06, -plates, plates, 0.012)]),
  ]);
  const drumY = plateBottom + drum.height;
  const drumW = drum.radius;
  brass("drum", 1, [axle(drumW, drumY, -drum.length / 2, drum.length / 2, drum.radius), axle(drumW, drumY, -plates - 0.04, plates + 0.07, 0.02)]);
  brass("great wheel", 2, [axle(drumW, drumY, plates - plateThickness / 2 - gap - 0.016, plates - plateThickness / 2 - gap, wheel)]);
  // The train: each pinion meshes with the wheel before it; the last axle drives the lens's shaft and the governor.
  const second = { w: drumW - (wheel + 0.05) * Math.cos(40 * degrees), y: drumY + (wheel + 0.05) * Math.sin(40 * degrees) };
  const third = { w: second.w + (0.16 + 0.04) * Math.cos(50 * degrees), y: second.y + (0.16 + 0.04) * Math.sin(50 * degrees) };
  const shaft = { u: -0.56, w: third.w };
  brass("second wheel", 3, [
    axle(second.w, second.y, -plates - 0.02, plates + 0.02, 0.012),
    axle(second.w, second.y, plates - plateThickness / 2 - gap - 0.016, plates - plateThickness / 2 - gap, 0.05),
    axle(second.w, second.y, -plates + plateThickness / 2 + gap, -plates + plateThickness / 2 + gap + 0.012, 0.16),
  ]);
  brass("third wheel", 4, [
    axle(third.w, third.y, shaft.u - 0.02, plates + 0.02, 0.012),
    axle(third.w, third.y, -plates + plateThickness / 2 + gap + 0.012 + gap, -plates + plateThickness / 2 + gap + 0.024 + gap, 0.04),
    axle(third.w, third.y, shaft.u + 0.025, shaft.u + 0.045, 0.05),
  ]);
  const pinionY = (lensFrame.base.heights[0] + lensFrame.base.heights[1]) / 2;
  const pinionRadius = Math.hypot(shaft.u, shaft.w);
  brass("drive shaft", 5, [
    { kind: "cylinder", from: framePoint(shaft.u, shaft.w, third.y - 0.03), to: framePoint(shaft.u, shaft.w, pinionY + 0.03), radius: 0.012 },
    { kind: "cylinder", from: framePoint(shaft.u, shaft.w, third.y - 0.045), to: framePoint(shaft.u, shaft.w, third.y - 0.025), radius: 0.05 },
    { kind: "cylinder", from: framePoint(shaft.u, shaft.w, pinionY - 0.025), to: framePoint(shaft.u, shaft.w, pinionY + 0.025), radius: lensFrame.base.radii[0] - gap - pinionRadius },
  ]);
  const governorTop = tableTop - pedestal.tableThickness - 0.06;
  brass("governor", 6, [
    { kind: "cylinder", from: framePoint(0, 0, topY - 0.01), to: framePoint(0, 0, governorTop), radius: 0.01 },
    ...[-1, 1].flatMap((side): Shape[] => [
      { kind: "cylinder", from: framePoint(0, 0, governorTop - 0.01), to: framePoint(side * 0.11, 0, governorTop - 0.15), radius: 0.006 },
      { kind: "sphere", centre: framePoint(side * 0.11, 0, governorTop - 0.15), radius: 0.035 },
    ]),
  ]);
  brass("crank", 7, [
    { kind: "box", centre: framePoint(plates + 0.06, drumW, drumY + 0.1), size: [0.02, 0.24, 0.04], yaw: axleAngle },
    axle(drumW, drumY + 0.2, plates + 0.07, plates + 0.18, 0.016),
  ]);
  // The lamp, fixed on its stand at the focus.
  const burnerTop = lamp.burner.top;
  drafts.push({
    group: "lamp",
    kind: "lamp",
    material: "brass",
    assembly: "lamp",
    rank: 0,
    shapes: [
      { kind: "cylinder", from: [0, tableTop + 0.01 + gap, 0], to: [0, burnerTop - 0.14, 0], radius: 0.03 },
      { kind: "cylinder", from: [0, burnerTop - 0.145, 0], to: [0, burnerTop, 0], radius: lamp.burner.radius },
    ],
  });
  // The chimney stands on the burner round the flame.
  drafts.push({ group: "lamp", kind: "chimney", material: "glass", assembly: "chimney", rank: 1, shapes: [{ kind: "cylinder", from: [0, burnerTop + gap, 0], to: [0, lens.focus + 0.45, 0], radius: 0.05 }] });
  return drafts;
}

// ---------------------------------------------------------------------------------------------------------------
// The parts and their laying order
// ---------------------------------------------------------------------------------------------------------------

export const lanternParts: readonly LanternPart[] = (() => {
  const drafts = [...deckDrafts(), ...corniceDrafts(), ...railingDrafts(), ...lanternDrafts(), ...lensDrafts(), ...machineDrafts()];
  const parts: LanternPart[] = [];
  for (const group of lanternGroups) {
    const inGroup = drafts.filter((draft) => draft.group === group);
    const low = Math.min(...inGroup.map((draft) => draft.rank));
    const high = Math.max(...inGroup.map((draft) => draft.rank));
    for (const draft of inGroup) {
      const { rank, ...part } = draft;
      parts.push({ ...part, id: parts.length, order: high > low ? (rank - low) / (high - low) : 0 });
    }
  }
  return parts;
})();

/**
 * The lens's glass arrives ring by ring from the belt outward, the same ring in all three panels at once and the back's
 * rings with the front's at the same angle: each ring's place in the lens group's order, after the frame's base ring
 * and astragals and before its crown ring (their ranks run from −2 to lensStages).
 */
export function lensRingOrder(ring: LensRing): number {
  return (ring.stage + 2) / (lensStages + 2);
}

// ---------------------------------------------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------------------------------------------

/** What the climb needs (phase 5): room for a camera this far round its line into the lens and out through the central bullseye. */
const passageClear = 0.12;

/**
 * The line the climb's camera can take from the stair's top into the lens and out (phase 5 refines it): from the end of
 * the walking line at eye height up to the focal plane outside the back of the lens, in through the back's glass,
 * round the lamp, and out along the central bullseye's axis through a pane of the glazing, over the railing.
 */
export const lensPassage: readonly Point3[] = (() => {
  const end = walkAt(walkLength, { x: 0, y: 0, z: 0 });
  const entry = Math.atan2(end.z, end.x);
  const at = (radius: number, angle: number, y: number): Point3 => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  const round: Point3[] = [];
  const turn = wrapHalf(facing - entry);
  for (let k = 0; k <= 24; k += 1) round.push(at(0.4, entry + (turn * k) / 24, lens.focus));
  return [[end.x, end.y + walkingEye, end.z], at(1.45, entry, lens.focus), ...round, at(10, facing, lens.focus)];
})();

type Body = { readonly name: string; readonly assembly: string; readonly glass: boolean; readonly points: Point3[]; readonly bounds: Bounds; readonly inside: (p: Point3, margin: number) => boolean };

function bodies(spacing: number): Body[] {
  const list: Body[] = [];
  for (const part of lanternParts) {
    part.shapes.forEach((shape, k) => {
      const points = shapePoints(shape, spacing);
      list.push({ name: `the ${part.kind} (part ${part.id}, shape ${k})`, assembly: part.assembly, glass: part.material === "glass", points, bounds: boundsOf(points), inside: (p, m) => insideShape(shape, p, m) });
    });
  }
  for (const section of lensSections) {
    for (const ring of ringsOf(section)) {
      const points = ringPoints(ring, section, spacing);
      list.push({ name: `the lens's ${ring.zone} ring ${ring.id} in section ${section.index}`, assembly: `ring ${ring.id} ${section.index}`, glass: true, points, bounds: boundsOf(points), inside: (p, m) => insideRing(ring, section, p, m) });
    }
  }
  return list;
}

/** A 2D segment–polygon test: whether the segment from a to b passes through the polygon's inside. */
function segmentHits(polygon: readonly ProfilePoint[], a: ProfilePoint, b: ProfilePoint): boolean {
  for (let k = 1; k < 40; k += 1) {
    const t = k / 40;
    if (insidePolygon(polygon, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0)) return true;
  }
  return false;
}

/**
 * The lens's optics and the room round it, cheap enough to check wherever the model loads: each ring sends its middle
 * ray out level, the reflecting faces reflect totally, the rings' bands leave no gap, the lens clears the glazing and
 * the stair, its light passes between the glazing bar and the sill, and the central bullseye looks through a pane.
 */
function checkLens(): void {
  for (const ring of lensRings) {
    const [b0, b1] = ring.band;
    const middle = (b0 + b1) / 2;
    if (ring.zone === "refracting" || ring.zone === "bullseye") {
      if (ring.zone === "bullseye") continue;
      // In through the flat face at x = f, out through the facet: the ray must leave level.
      const inside = Math.asin(Math.sin(middle) / n);
      const [, a] = ring.profile[0] ?? [0, 0];
      const [, b] = ring.profile[1] ?? [0, 0];
      const p3 = ring.profile[2] ?? [0, 0];
      const p4 = ring.profile[3] ?? [0, 0];
      const tilt = Math.atan2(p4[0] - p3[0], p3[1] - p4[1]);
      const incidence = inside - tilt;
      const out = Math.asin(n * Math.sin(incidence)) + tilt;
      if (Math.abs(out) > 0.2 * degrees) throw new Error(`the lens's refracting ring ${ring.id} sends its light ${(out / degrees).toFixed(2)}° off level`);
      if (!(b > a)) throw new Error(`the lens's refracting ring ${ring.id} has no height`);
    } else {
      const incidence = ring.zone === "back" ? Math.PI / 4 : Math.PI / 2 - middle / 2;
      if (incidence < critical + 0.5 * degrees) throw new Error(`the lens's ${ring.zone} ring ${ring.id} does not reflect totally (${(incidence / degrees).toFixed(1)}°)`);
    }
    if (!rayThrough(ring.profile, middle)) throw new Error(`the lens's ring ${ring.id} lies outside its band`);
  }
  for (let k = 1; k < lensRings.length; k += 1) {
    const a = lensRings[k - 1];
    const b = lensRings[k];
    if (a && b && a.zone !== "back" && b.zone !== "back" && Math.abs(a.band[1] - b.band[0]) > 1e-9) throw new Error(`the lens's rings ${a.id} and ${b.id} leave a gap in its light`);
  }
  // The room round it.
  const frontReach = Math.max(...lensRings.filter((r) => r.zone !== "back").flatMap((r) => r.profile.map((p) => p[0] / Math.cos(lens.panelWidth / 2))));
  const backReachMax = Math.max(...lensRings.filter((r) => r.zone === "back").flatMap((r) => r.profile.map((p) => p[0])));
  const reach = Math.max(frontReach, backReachMax, lensFrame.base.radii[1], lens.focalLength / Math.cos(lens.panelWidth / 2) + 0.15, pedestal.table[1]);
  const glazingInner = lantern.glazing - lantern.base.inset - lantern.base.thickness;
  if (reach + 0.6 > glazingInner) throw new Error(`the lens leaves ${(glazingInner - reach).toFixed(2)} m to walk round it inside the glazing`);
  if (reach > stair.inner - 0.1) throw new Error(`the lens reaches ${reach.toFixed(2)} m from the axis, into the stair's space`);
  if (lensFrame.base.heights[0] < lantern.sill || lensFrame.crown.heights[1] > lantern.bar - lantern.glazingBar.cap / 2) {
    throw new Error("the lens's light does not pass between the sill and the glazing bar");
  }
  const paneOff = Math.abs(wrapHalf(facing - lantern.turn - Math.round((facing - lantern.turn) / sideAngle) * sideAngle));
  if (paneOff > 1e-9) throw new Error("the central bullseye does not look out through the middle of a pane");
  if (lensFrame.crown.heights[1] + 0.3 > lantern.head) throw new Error("the lens stands too near the lantern's head");
}

checkLens();

/** No ring shades another's light: the middle ray of each reaches it from the focus and leaves it past every other ring. */
function checkLensLight(): void {
  for (const ring of lensRings) {
    const middle = (ring.band[0] + ring.band[1]) / 2;
    // Its light from the focus and out reaches it past every other ring of its kind.
    const kind = lensRings.filter((other) => other.id !== ring.id && (other.zone === "back") === (ring.zone === "back"));
    const span = rayThrough(ring.profile, middle);
    if (!span) throw new Error(`the lens's ring ${ring.id} lies outside its band`);
    const at = (s: number): ProfilePoint => [s * Math.cos(middle), s * Math.sin(middle)];
    const ways: [ProfilePoint, ProfilePoint][] = [[[0, 0], at(span[0])]];
    if (ring.zone === "catadioptric") {
      // Reflected where the middle ray meets the outer face, it runs level out through the front face.
      const front = Math.max(...ring.profile.map((p) => p[0]));
      const y = at(span[1])[1] - 0.001;
      ways.push([[front + 0.001, y], [front + 1, y]]);
    } else if (ring.zone !== "back") {
      ways.push([[Math.max(...ring.profile.map((p) => p[0])), Math.max(...ring.profile.map((p) => p[1])) - 0.01], [2, Math.max(...ring.profile.map((p) => p[1])) - 0.01]]);
    }
    for (const other of kind) {
      for (const [a, b] of ways) if (segmentHits(other.profile, a, b)) throw new Error(`the lens's ring ${other.id} shades the light of ring ${ring.id}`);
    }
  }
}


/**
 * Everything checked against everything else at points no further apart than `spacing`; it throws, so a top that breaks
 * a rule never builds. Above the deck nothing stands in the stair's space; the deck keeps out of its hatch and out of
 * the last flight's headroom; parts of different assemblies stand at least `gap` apart (less a hair for sampling);
 * nothing but glass stands on the climb's passage.
 */
export function checkLantern(spacing: number): void {
  checkLensLight();
  const list = bodies(spacing);
  const flight = storeys[storeys.length - 1]?.flight;
  for (const body of list) {
    const isDeck = body.assembly === "deck";
    for (const [x, y, z] of body.points) {
      const r = Math.hypot(x, z);
      const angle = Math.atan2(z, x);
      if (isDeck) {
        if (r > deckHatch.inner + 1e-6 && r < bore && within(angle, deckHatch.from, deckHatch.to)) throw new Error(`${body.name} stands in the deck's hatch`);
        if (flight && r >= stair.inner - 0.05 && within(angle, flight.start, flight.end)) {
          const unwrapped = flight.start + ((angle - flight.start) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
          if (y < pitchLine(flight, unwrapped) + stair.headroom) throw new Error(`${body.name} cuts the last flight's headroom`);
        }
      } else if (y > deck.top - 0.01 && inStairSpace(x, y, z)) {
        throw new Error(`${body.name} stands in the stair's space`);
      }
      if (!isDeck && y < deck.top + gap - 1e-6 && r < bore + 0.5) throw new Error(`${body.name} stands below the deck`);
    }
  }
  const margin = gap - 0.0005;
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      if (a.assembly === b.assembly || !meet(a.bounds, b.bounds, margin)) continue;
      const touches = (from: Body, into: Body) => from.points.some((p) => meet(pointBounds(p), into.bounds, margin) && into.inside(p, margin));
      if (touches(a, b) || touches(b, a)) throw new Error(`${a.name} and ${b.name} touch`);
    }
  });
  // The weight's cable hangs clear of everything from the drum it leaves down through the deck's hole.
  for (let y = deck.underside - 0.05; y < cableTop; y += 0.01) {
    const p: Point3 = [0, y, 0];
    const hit = list.find((body) => !body.name.startsWith("the drum ") && meet(pointBounds(p), body.bounds, cableRadius + gap) && body.inside(p, cableRadius + gap));
    if (hit) throw new Error(`${hit.name} stands in the way of the weight's cable`);
  }
  const opaque = list.filter((body) => !body.glass);
  for (let k = 1; k < lensPassage.length; k += 1) {
    const a = lensPassage[k - 1];
    const b = lensPassage[k];
    if (!a || !b) continue;
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.02);
    for (let s = 0; s <= count; s += 1) {
      const t = s / count;
      const p: Point3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const hit = opaque.find((body) => meet(pointBounds(p), body.bounds, passageClear) && body.inside(p, passageClear));
      if (hit) throw new Error(`${hit.name} stands on the climb's passage into the lens`);
    }
  }
}

// Tens of thousands of points: the check runs where the model is built and checked (the static build, the server and the
// Node scripts), not in the visitor's browser.
if (typeof window === "undefined") checkLantern(0.05);
