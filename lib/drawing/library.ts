import { solidCourses } from "@/lib/lighthouse/tower";
import { furniture } from "@/lib/drawing/furniture";
import * as ground from "@/lib/drawing/ground";
import * as light from "@/lib/drawing/light";
import * as masonry from "@/lib/drawing/masonry";
import * as outside from "@/lib/drawing/outside";
import * as shaft from "@/lib/drawing/shaft";
import * as top from "@/lib/drawing/top";
import * as way from "@/lib/drawing/way";

/**
 * The shared library behind the fallback drawings (PROMPT.md §3.4): every part once, as layers from back to front.
 * lib/drawing/sheets.ts puts the parts together into each chapter's drawing.
 */

/** What a layer is drawn as: its fill and its pen (components/drawing/looks.ts). */
export type Look =
  | "rockBehind"
  | "rock"
  | "strata"
  | "rockJoint"
  | "sea"
  | "seaSurface"
  | "seaBody"
  | "starFaint"
  | "starMiddling"
  | "starBright"
  | "cutFace"
  | "cutEdge"
  | "joint"
  | "dowel"
  | "hollow"
  | "hollowJoint"
  | "reveal"
  | "daylight"
  | "floorBeam"
  | "tread"
  | "rail"
  | "wood"
  | "iron"
  | "floor"
  | "tube"
  | "tubeHollow"
  | "cable"
  | "weight"
  | "glassRoom"
  | "lensGlass"
  | "glow"
  | "ring"
  | "bronze"
  | "pedestal"
  | "plate"
  | "plateJoint"
  | "frame"
  | "copper"
  | "rib"
  | "railing"
  | "planJoint"
  | "planDowel"
  | "way"
  | "wayBefore"
  | "faceShade"
  | "horizon"
  | "farTower"
  | "farStreak"
  | "lamp"
  | "halo"
  | "beam"
  | "ray";

/** A path in centimetres, or in millimetres where it is `fine`; the outlines other layers are drawn from have no look. */
type PathLayer = { readonly kind: "path"; readonly look?: Look; readonly path: string; readonly fine: boolean };
type CircleLayer = { readonly kind: "circle"; readonly look: Look; readonly height: number; readonly radius: number };
/** Another part, moved across or mirrored about the axis; a look draws an outline that has none of its own. */
type PartLayer = { readonly kind: "part"; readonly part: string; readonly look?: Look; readonly across?: number; readonly mirrored?: boolean };
export type Layer = PathLayer | CircleLayer | PartLayer;

const path = (look: Look, drawn: string): Layer => ({ kind: "path", look, path: drawn, fine: false });
const fine = (look: Look, drawn: string): Layer => ({ kind: "path", look, path: drawn, fine: true });
const outline = (drawn: string): readonly Layer[] => [{ kind: "path", path: drawn, fine: false }];
const part = (id: string, options: Omit<PartLayer, "kind" | "part"> = {}): Layer => ({ kind: "part", part: id, ...options });

const plan = ({ outline: edge, joints, dowels }: masonry.Plan): readonly Layer[] => [
  path("cutFace", edge),
  path("planJoint", joints),
  path("planDowel", dowels),
  path("cutEdge", edge),
];

const weight = (wound: number): readonly Layer[] => {
  const drawn = shaft.weightAtWinding(wound);
  return [path("cable", drawn.cable), path("weight", drawn.weight)];
};

/** The sea's stretches side by side, past the widest screen's frame. */
const stretches = (id: string, length: number, count: number) => Array.from({ length: count }, (_, k) => part(id, { across: (k - count / 2) * length }));

/** The first course and the solid base's last, from above. */
export const planFirst = masonry.planOf(0);
export const planLast = masonry.planOf(solidCourses - 1);

const entries = {
  rock: [path("rockBehind", ground.rockBehind), path("rock", ground.rock), path("strata", ground.strata), path("rockJoint", ground.rockJoints)],
  "sea-lines-stretch": [path("sea", ground.seaLines)],
  "sea-surface-stretch": [path("seaSurface", ground.seaSurface)],
  "sea-body-stretch": [path("seaBody", ground.seaBody)],
  "sea-lines": stretches("sea-lines-stretch", ground.seaStretch, 6),
  "sea-surface": stretches("sea-surface-stretch", ground.seaStretch, 6),
  /** The water before a standing tower's foot, its lines left to a layer that fades. */
  "sea-front": [...stretches("sea-body-stretch", ground.seaStretch, 2), part("sea-surface")],
  stars: [path("starFaint", ground.stars.faint), path("starMiddling", ground.stars.middling), path("starBright", ground.stars.bright)],

  "first-outline": outline(masonry.firstCourseOutline),
  "base-outline": outline(masonry.baseOutline),
  "wall-outline": outline(masonry.wallOutline),
  "first-joints": [path("joint", masonry.firstCourseJoints)],
  "base-joints": [part("first-joints"), path("joint", masonry.baseJoints), path("dowel", masonry.baseDowels)],
  /** The first course in the bed, the solid base, and the whole cut wall. */
  "first-course": [part("first-outline", { look: "cutFace" }), part("first-joints"), part("first-outline", { look: "cutEdge" })],
  base: [part("base-outline", { look: "cutFace" }), part("base-joints"), part("base-outline", { look: "cutEdge" })],
  wall: [
    part("wall-outline", { look: "cutFace" }),
    part("base-joints"),
    path("joint", masonry.shaftJoints),
    path("dowel", masonry.shaftDowels),
    part("wall-outline", { look: "cutEdge" }),
  ],
  "plan-first": plan(planFirst),
  "plan-last": plan(planLast),

  hollow: [
    path("hollow", shaft.hollow),
    path("hollowJoint", shaft.hollowJoints),
    path("reveal", shaft.reveals),
    path("daylight", shaft.daylight),
    path("floorBeam", shaft.floorBeams),
    path("tread", shaft.stairTreads),
    path("rail", shaft.stairRails),
  ],
  rooms: [...furniture.map((sheet) => path(sheet.material, sheet.path)), path("floor", shaft.floors)],
  tube: [path("tube", shaft.tube), path("tubeHollow", shaft.tubeHollow)],
  /** The shaft as the chapter leaves it: no floors, no rooms, no top. */
  shaft: [part("hollow"), part("tube"), part("wall")],
  "lens-side": [fine("ring", top.sideRings)],
  top: [
    fine("glassRoom", top.glassRoom),
    fine("pedestal", top.pedestal),
    fine("lensGlass", top.lensGlass),
    fine("glow", top.glow),
    fine("ring", top.middleRings),
    part("lens-side"),
    part("lens-side", { mirrored: true }),
    fine("bronze", top.lensBronze),
    fine("plate", top.basePlates),
    fine("plateJoint", top.basePlateJoints),
    fine("frame", top.lanternFrame),
    fine("copper", top.ventilatorNeck),
    fine("copper", top.ventilatorBall),
    fine("copper", top.dome),
    fine("rib", top.domeRibs),
    fine("railing", top.railings),
  ],
  /** The finished tower in section. */
  tower: [part("hollow"), part("rooms"), part("tube"), part("wall"), path("cutFace", masonry.crownOutline), path("cutEdge", masonry.crownOutline), part("top")],
  "weight-down": weight(0),
  "weight-up": weight(100),
  way: [path("wayBefore", way.wayBefore), path("way", way.wayBehind)],
  /** The finished tower from outside. */
  outside: [
    path("cutFace", outside.outline),
    ...outside.shades.map((shade) => path("faceShade", shade)),
    path("joint", outside.faceJoints),
    path("reveal", outside.faceOpenings),
    path("cutEdge", outside.outline),
    part("top"),
    path("plate", masonry.galleryOutline),
  ],

  halo: [{ kind: "circle", look: "halo", height: 0, radius: light.haloRadius }],
  "beam-right": [path("beam", light.beamWedge), path("ray", light.beamRays)],
  /** The lit lantern's light in the air, its middle on the focal plane. */
  beams: [part("halo"), part("beam-right"), part("beam-right", { mirrored: true })],

  "offing-stretch": [path("sea", light.offingLines)],
  offing: stretches("offing-stretch", light.offingStretch, 6),
  horizon: [path("horizon", light.horizon)],
  /** One of Landfall's lights: its tower, its light, and the light's streak on the swell. */
  "far-tower": [fine("farTower", light.farTower)],
  "far-streak": [fine("farStreak", light.farStreak)],
  "far-light": [
    { kind: "circle", look: "halo", height: light.farLightHeight, radius: light.farHaloRadius },
    { kind: "circle", look: "lamp", height: light.farLightHeight, radius: light.farLampRadius },
  ],
} satisfies Record<string, readonly Layer[]>;

export type PartId = keyof typeof entries;

/** Every part with its layers, in an order in which each stands before those that use it. */
export const library: readonly (readonly [id: string, layers: readonly Layer[]])[] = Object.entries(entries);

for (const [id, layers] of library) {
  for (const layer of layers) if (layer.kind === "part" && !(layer.part in entries)) throw new Error(`the drawing part ${id} uses ${layer.part}, which does not exist`);
}
