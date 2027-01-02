import type { Look } from "@/lib/drawing/library";

/**
 * The drawings' look, "line" (docs/ART_DIRECTION.md, Variants, Fallback): an engineer's sheet in fine lines of a few
 * constant weights (pen-*). Every tone is a share of the text's colour in the page's (tone-* fills, ink-* draws; app/globals.css),
 * so the same drawing stands in ink by day and in lamp by night. What the lamp lights takes its colour.
 */
const gradientOf = (id: string) => `drawing-${id}`;
export const gradients = { beam: gradientOf("beam-light"), ray: gradientOf("ray-light"), halo: gradientOf("halo-light") } as const;

type Drawn = { readonly className: string; readonly fill?: string; readonly stroke?: string };

const outlined = "fill-none stroke-current";

export const looks: Readonly<Record<Look, Drawn>> = {
  rockBehind: { className: "tone-4 ink-45 pen-fine" },
  rock: { className: "tone-9 stroke-current pen-edge" },
  strata: { className: "fill-none ink-42 pen-hair" },
  rockJoint: { className: "fill-none ink-60 pen-hair" },
  sea: { className: "fill-none ink-42 pen-hair" },
  seaSurface: { className: "fill-none ink-80 pen-line" },
  seaBody: { className: "fill-page" },
  starFaint: { className: `${outlined} pen-star opacity-40` },
  starMiddling: { className: `${outlined} pen-star-middling opacity-50` },
  starBright: { className: `${outlined} pen-star-bright opacity-70` },
  cutFace: { className: "fill-page" },
  cutEdge: { className: `${outlined} pen-edge` },
  joint: { className: "fill-none ink-48 pen-hair" },
  dowel: { className: "tone-38" },
  hollow: { className: "tone-15" },
  hollowJoint: { className: "fill-none ink-34 pen-hair" },
  reveal: { className: "tone-26 ink-80 pen-fine" },
  daylight: { className: "fill-page" },
  floorBeam: { className: "tone-28 ink-80 pen-hair" },
  tread: { className: "tone-40 stroke-current pen-hair" },
  rail: { className: "fill-none ink-85 pen-hair" },
  wood: { className: "tone-3 stroke-current pen-fine" },
  iron: { className: "tone-48 stroke-current pen-fine" },
  floor: { className: "fill-current" },
  tube: { className: "fill-page stroke-current pen-fine" },
  tubeHollow: { className: "tone-36" },
  cable: { className: `${outlined} pen-fine` },
  weight: { className: "fill-current" },
  glassRoom: { className: "tone-5" },
  lensGlass: { className: "tone-12" },
  glow: { className: "fill-lamp opacity-lit" },
  ring: { className: "fill-none ink-80 pen-hair" },
  bronze: { className: "fill-current" },
  pedestal: { className: "tone-60" },
  plate: { className: "tone-12 stroke-current pen-fine" },
  plateJoint: { className: "fill-none ink-70 pen-hair" },
  frame: { className: "fill-current" },
  copper: { className: "tone-12 stroke-current pen-line" },
  rib: { className: "fill-none ink-80 pen-hair" },
  railing: { className: `${outlined} pen-fine` },
  planJoint: { className: "fill-none ink-75 pen-fine" },
  planDowel: { className: "fill-none ink-55 pen-dowel" },
  way: { className: `${outlined} pen-way` },
  wayBefore: { className: `${outlined} pen-dotted` },
  faceShade: { className: "fill-current/3" },
  horizon: { className: "fill-none ink-70 pen-line" },
  farTower: { className: "tone-34" },
  farStreak: { className: "fill-none stroke-lamp pen-line opacity-75" },
  lamp: { className: "fill-lamp" },
  halo: { className: "", fill: `url(#${gradients.halo})` },
  beam: { className: "", fill: `url(#${gradients.beam})` },
  ray: { className: "fill-none pen-hair", stroke: `url(#${gradients.ray})` },
};
