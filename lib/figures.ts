import { roomIds } from "@/lib/beats";
import { storeys, treads, weightTube, type StoreyId } from "@/lib/lighthouse/interior";
import { lens, weightAt, weightMass } from "@/lib/lighthouse/lantern";
import { windows } from "@/lib/lighthouse/openings";
import { reefTop } from "@/lib/lighthouse/reef";
import { items, type ItemKind } from "@/lib/lighthouse/rooms";
import { highWater, minutesClear } from "@/lib/lighthouse/tide";
import { bed, bore, masonryTop, solidCourses, solidTop, stones, towerRadius } from "@/lib/lighthouse/tower";

/** How many items of a kind a storey holds, in both halves. */
export function countIn(storey: StoreyId, kind: ItemKind): number {
  const index = storeys.findIndex((s) => s.id === storey);
  return items.filter((item) => item.storey === index && item.kind === kind).length;
}

export const firstCourseStones = stones.filter((stone) => stone.course === 0);
export const bedDepth = reefTop - bed.floor;
export const tubeLength = weightTube.top - weightTube.bottom;
/** The prism rings round each bullseye. */
export const panelRings = lens.refractingRings + lens.catadioptricRings;

const firstWeights = firstCourseStones.map((stone) => stone.weight);

/** The numbers the chapters' lines give (lib/content.ts lines), all from the model: metres, tonnes, minutes, seconds. Read on the server only. */
export const figures = {
  bed: { minutes: minutesClear(bed.floor), breadth: 2 * bed.radius, depth: bedDepth },
  firstCourse: { stones: firstCourseStones.length, lightest: Math.min(...firstWeights), heaviest: Math.max(...firstWeights) },
  wall: { solidCourses, atDoor: towerRadius(solidTop) - bore, atTop: towerRadius(masonryTop) - bore },
  shaft: { treads: treads.length, tube: tubeLength, windows: windows.length },
  rooms: {
    count: roomIds.length,
    breadth: 2 * bore,
    casks: countIn("store", "cask"),
    crates: countIn("store", "crate"),
    armchairs: countIn("sitting", "armchair"),
  },
  gallery: masonryTop - highWater,
  lens: { panels: lens.panels, rings: panelRings, turn: lens.turn },
  stones: stones.length,
  weight: { tonnes: weightMass / 1000, travel: weightAt(100) - weightAt(0) },
};

export type Figures = typeof figures;
