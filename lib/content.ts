import type { ChapterId } from "@/lib/beats";
import type { Character } from "@/lib/light";

export const site = {
  name: "Holdfast",
  title: "Holdfast: a light on the Anvil",
  description:
    "Holdfast builds lights on rocks the sea covers. Follow one tower on the Anvil, course by course, from bare rock to its first night.",
  storyLine:
    "Everything on this rock gives way except what is made to hold: stone locked into stone, and a light that keeps its rhythm.",
} as const;

/** text: the engineer (roman); log: the keeper (italic); reading: a live reading (italic, tabular figures). */
export type Block = { readonly kind: "text" | "log" | "reading"; readonly text: string };

export type ChapterCopy = { readonly title: string; readonly blocks: readonly Block[] };

export const hero = {
  wordmark: site.name,
  line: site.storyLine,
  reading: "Tide 4.6 m above chart datum, falling",
} as const;

/**
 * "Lower the stone" (chapter 3): its label and the reading it gives, which is also its value text for assistive
 * technology; the heights come from the model. Temporary wording until phase 8.
 */
export const stoneControl = {
  label: "Lower the stone",
  waiting: "Last stone not yet lifted",
  hanging: (metres: string) => `Hanging ${metres} m above its seat`,
  set: "Set in its seat",
} as const;

/** "Wind the clockwork" (components/CrankControl.tsx): its label and its value text, which the reading repeats. Temporary wording until phase 8. */
export const crankControl = {
  label: "Wind the clockwork",
  wound: (percent: number) => (percent <= 0 ? "Clockwork run down" : percent >= 100 ? "Clockwork fully wound" : `Clockwork wound ${percent} percent`),
} as const;

/**
 * Landfall's question (components/LandfallControl.tsx): the options name the lights by where they stand, from left to
 * right (lib/light.ts seaLights), and only assistive technology is told their rhythms, which a sighted visitor counts.
 * Each answer's line keeps to one line at 375 px. Temporary wording until phase 8.
 */
export const landfallControl = {
  question: "Three lights on the horizon. Which one is Holdfast?",
  options: ["The light on the left", "The light in the middle", "The light on the right"],
  rhythm: (character: Character) =>
    character.kind === "occulting"
      ? `Steady, dark for ${character.dark} seconds in every ${character.period}.`
      : `${countWord(character.group)} flashes every ${character.period} seconds.`,
  wrong: (character: Character) =>
    character.kind === "occulting" ? "That light burns, then goes dark. Count again." : `That light flashes ${timesWord(character.group)}. Count again.`,
  right: "That is Holdfast. The bow turns to safe water.",
} as const;

const countWords = ["No", "One", "Two", "Three", "Four"] as const;
const timesWords = ["never", "once", "twice", "three times", "four times"] as const;

function countWord(count: number): string {
  return countWords[count] ?? String(count);
}

function timesWord(count: number): string {
  return timesWords[count] ?? `${count} times`;
}

/** Thousands set apart by a comma: Newsreader has no narrow space for the engineering style. */
function grouped(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * The readings in Courses (components/Readings.tsx): each term and its value, from the model (lib/build.ts
 * readingsAt). The range is the geographic range, never the nominal range of the notation. Temporary wording until
 * phase 8.
 */
export const readings = {
  top: { term: "Top of the work", value: (metres: number) => `${Math.abs(metres).toFixed(1)} m ${metres < 0 ? "below" : "above"} high water` },
  stones: { term: "Stones set", value: (count: number) => grouped(count) },
  weight: { term: "Granite laid", value: (tonnes: number) => `${grouped(tonnes)} t` },
  range: { term: "Geographic range", value: (miles: number) => `${miles.toFixed(1)} nautical miles` },
} as const;

/**
 * The light label (components/LightLabel.tsx), built up as a chart writes a light (lib/light.ts lightStage): while
 * unlit the top's height above high water, set like the notation's 42m; then a fixed white light at its elevation;
 * then flashing; then the full characteristic (lib/light.ts notation), whose range is the nominal range.
 */
export const lightLabel = {
  unlit: (metres: number) => `Unlit ${metres.toFixed(1)}m`,
  fixed: (elevation: number) => `F W ${Math.round(elevation)}m`,
  flashing: (elevation: number) => `Fl W ${Math.round(elevation)}m`,
  full: ({ group, period, elevation, range }: { group: number; period: number; elevation: number; range: number }) =>
    `Fl(${group}) W ${period}s ${Math.round(elevation)}m ${range}M`,
} as const;

/** Labels that point at the build (lib/beats.ts anchorSpans), with numbers from the model. Temporary wording until phase 8. */
export const anchorLabels = {
  bed: (depth: number) => `Bed, cut ${depth.toFixed(2)} m into the gneiss`,
  firstCourse: (count: number) => `First course, ${count} stones`,
  door: (height: number) => `Door, ${height.toFixed(2)} m high`,
  stair: (count: number) => `Stair, ${count} treads`,
  weightTube: (length: number) => `Weight tube, ${length.toFixed(1)} m`,
  windows: (count: number) => `Windows, ${count}`,
  casks: (count: number) => `Casks, ${count}`,
  range: (width: number) => `Range, ${width.toFixed(1)} m wide`,
  bunks: (length: number) => `Bunks, ${length.toFixed(2)} m long`,
  armchairs: (count: number) => `Armchairs, ${count}`,
  desk: (width: number) => `Desk, ${width.toFixed(1)} m wide`,
  bullseye: (count: number) => `Bullseye panels, ${count}`,
  prismRing: (count: number) => `Prism rings, ${count} a panel`,
  clockwork: (seconds: number) => `Clockwork, ${seconds} s a turn`,
  weight: (kilograms: number) => `Weight, ${(kilograms / 1000).toFixed(1)} t`,
} as const;

/** Temporary copy for phase 0; the final copy is written in phase 8. */
export const chapters: Readonly<Record<ChapterId, ChapterCopy>> = {
  "low-water": { title: "Low water", blocks: [] },
  foundation: {
    title: "Foundation",
    blocks: [
      { kind: "text", text: "We cut the bed into the flat top of the reef, where the gneiss is sound." },
      { kind: "text", text: "The first course is set into the bed while the sea is out. Each stone weighs about three tonnes." },
      { kind: "log", text: "07:58. The flood comes back over the work. We wait on the ledge." },
    ],
  },
  courses: {
    title: "Courses",
    blocks: [
      {
        kind: "text",
        text: "Each stone is dovetailed to its neighbours and doweled to the course below. Nothing here is held by mortar alone.",
      },
    ],
  },
  shaft: {
    title: "The shaft",
    blocks: [
      {
        kind: "text",
        text: "Above the solid base the tower turns hollow: a spiral stair, a tube for the clockwork weight, and windows set away from the weather.",
      },
    ],
  },
  rooms: {
    title: "Rooms",
    blocks: [
      { kind: "log", text: "13:10. The kitchen range is lit. Smoke finds the flue on the first try." },
      { kind: "log", text: "15:40. The bunks are curved to the wall. The bedroom smells of new pine." },
    ],
  },
  lantern: {
    title: "Lantern and lens",
    blocks: [
      {
        kind: "text",
        text: "We build the lens ring by ring around the lamp: three bullseye panels, refracting prisms around them, reflecting prisms above and below.",
      },
    ],
  },
  climb: {
    title: "The climb",
    blocks: [
      { kind: "log", text: "19:52. Up the stair with the hand lamp. The windows show the sea going grey." },
      { kind: "log", text: "20:05. Into the lens. Every prism holds a piece of the lamp." },
    ],
  },
  night: {
    title: "Night",
    blocks: [{ kind: "text", text: "The tower stands finished and dark." }],
  },
  "first-light": {
    title: "First light",
    blocks: [{ kind: "text", text: "The clockwork turns the lens once every 15 seconds. Three panels give three flashes." }],
  },
  landfall: {
    title: "Landfall",
    // Its text is the question's legend (landfallControl).
    blocks: [],
  },
  holdfast: {
    title: "Holdfast",
    blocks: [{ kind: "log", text: "02:10. The storm has passed. The light keeps its rhythm." }],
  },
};
