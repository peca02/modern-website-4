import type { Look } from "@/lib/drawing/library";

/**
 * The drawings' look, "line" (docs/ART_DIRECTION.md, Variants, Fallback): an engineer's sheet in fine lines of a few
 * constant weights (pen-*). Every tone is a share of the text's colour in the page's (tone-* fills, ink-* draws; app/globals.css),
 * so the same drawing stands in ink by day and in lamp by night. What the lamp lights takes its colour. The names are the
 * classes the page draws with; the picture of a shared link, which has no classes, reads the shares out of them
 * (components/drawing/shapes.tsx).
 */
const gradientOf = (id: string) => `drawing-${id}`;
export const gradients = { beam: gradientOf("beam-light"), ray: gradientOf("ray-light"), halo: gradientOf("halo-light") } as const;

export type Fill = `tone-${number}` | "fill-page" | "fill-current" | "fill-current/3" | "fill-lamp";
export type Stroke = `ink-${number}` | "stroke-current" | "stroke-lamp";
export type Pen =
  | "pen-hair"
  | "pen-fine"
  | "pen-line"
  | "pen-edge"
  | "pen-way"
  | "pen-dotted"
  | "pen-star"
  | "pen-star-middling"
  | "pen-star-bright"
  | "pen-dowel";

/** What a layer is filled and drawn with; `fillLight` and `strokeLight` are gradients, the lamp's light dying away. */
export type Drawn = {
  readonly fill?: Fill;
  readonly stroke?: Stroke;
  readonly pen?: Pen;
  readonly opacity?: `opacity-${number}` | "opacity-lit";
  readonly fillLight?: string;
  readonly strokeLight?: string;
};

export const looks: Readonly<Record<Look, Drawn>> = {
  rockBehind: { fill: "tone-4", stroke: "ink-45", pen: "pen-fine" },
  rock: { fill: "tone-9", stroke: "stroke-current", pen: "pen-edge" },
  strata: { stroke: "ink-42", pen: "pen-hair" },
  rockJoint: { stroke: "ink-60", pen: "pen-hair" },
  sea: { stroke: "ink-42", pen: "pen-hair" },
  seaSurface: { stroke: "ink-80", pen: "pen-line" },
  seaBody: { fill: "fill-page" },
  starFaint: { stroke: "stroke-current", pen: "pen-star", opacity: "opacity-40" },
  starMiddling: { stroke: "stroke-current", pen: "pen-star-middling", opacity: "opacity-50" },
  starBright: { stroke: "stroke-current", pen: "pen-star-bright", opacity: "opacity-70" },
  cutFace: { fill: "fill-page" },
  cutEdge: { stroke: "stroke-current", pen: "pen-edge" },
  joint: { stroke: "ink-48", pen: "pen-hair" },
  dowel: { fill: "tone-38" },
  hollow: { fill: "tone-15" },
  hollowJoint: { stroke: "ink-34", pen: "pen-hair" },
  reveal: { fill: "tone-26", stroke: "ink-80", pen: "pen-fine" },
  daylight: { fill: "fill-page" },
  floorBeam: { fill: "tone-28", stroke: "ink-80", pen: "pen-hair" },
  tread: { fill: "tone-40", stroke: "stroke-current", pen: "pen-hair" },
  rail: { stroke: "ink-85", pen: "pen-hair" },
  wood: { fill: "tone-3", stroke: "stroke-current", pen: "pen-fine" },
  iron: { fill: "tone-48", stroke: "stroke-current", pen: "pen-fine" },
  floor: { fill: "fill-current" },
  tube: { fill: "fill-page", stroke: "stroke-current", pen: "pen-fine" },
  tubeHollow: { fill: "tone-36" },
  cable: { stroke: "stroke-current", pen: "pen-fine" },
  weight: { fill: "fill-current" },
  glassRoom: { fill: "tone-5" },
  lensGlass: { fill: "tone-12" },
  glow: { fill: "fill-lamp", opacity: "opacity-lit" },
  ring: { stroke: "ink-80", pen: "pen-hair" },
  bronze: { fill: "fill-current" },
  pedestal: { fill: "tone-60" },
  plate: { fill: "tone-12", stroke: "stroke-current", pen: "pen-fine" },
  plateJoint: { stroke: "ink-70", pen: "pen-hair" },
  frame: { fill: "fill-current" },
  copper: { fill: "tone-12", stroke: "stroke-current", pen: "pen-line" },
  rib: { stroke: "ink-80", pen: "pen-hair" },
  railing: { stroke: "stroke-current", pen: "pen-fine" },
  planJoint: { stroke: "ink-75", pen: "pen-fine" },
  planDowel: { stroke: "ink-55", pen: "pen-dowel" },
  way: { stroke: "stroke-current", pen: "pen-way" },
  wayBefore: { stroke: "stroke-current", pen: "pen-dotted" },
  faceShade: { fill: "fill-current/3" },
  horizon: { stroke: "ink-70", pen: "pen-line" },
  farTower: { fill: "tone-34" },
  farStreak: { stroke: "stroke-lamp", pen: "pen-line", opacity: "opacity-75" },
  lamp: { fill: "fill-lamp" },
  halo: { fillLight: gradients.halo },
  beam: { fillLight: gradients.beam },
  ray: { strokeLight: gradients.ray, pen: "pen-hair" },
};
