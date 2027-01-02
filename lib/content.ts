import type { ChapterId, RoomId } from "@/lib/beats";
import type { Figures } from "@/lib/figures";
import type { Character } from "@/lib/light";

export const site = {
  name: "Holdfast",
  title: "Holdfast: a light on the Anvil",
  description:
    "Holdfast builds lights on rocks the sea covers. One tower on the Anvil, built course by course, from bare rock to its first night.",
  storyLine:
    "Everything on this rock gives way except what is made to hold: stone locked into stone, and a light that keeps its rhythm.",
  /** The footer's credit line; the name is a placeholder until the end of the project (docs/ART_DIRECTION.md, Site-wide elements). */
  credit: "Designed by Name Surname",
} as const;

/** What the picture of a shared link shows, for whoever does not see it (app/opengraph-image.tsx); the light's notation stands in it. */
export const linkPicture = {
  alt: (notation: string) =>
    `${site.name}. A rock lighthouse drawn in section: the dome, the lens, the gallery and the rooms under it, the stair along the wall. Its light: ${notation}.`,
} as const;

/** The header (components/Header.tsx, SoundButton.tsx, ChapterIndex.tsx). `toStart` follows the wordmark for assistive technology alone. */
export const header = {
  toStart: "to the start",
  skip: "Skip to the story",
  chapters: "Chapters",
  close: "Close",
  /** The sound button gives the state it is in (components/SoundButton.tsx). */
  soundOff: "Sound off",
  soundOn: "Sound on",
} as const;

/** What the preloader writes under the name: how many of its lines stand, in percent (components/Preloader.tsx). */
export const preloader = {
  loading: (percent: number) => `Loading ${percent}%`,
} as const;

export const hero = {
  wordmark: site.name,
  line: site.storyLine,
  /** The tide's live reading: its height above chart datum, and whether it still falls or low water stands. */
  tide: (metres: number, low: boolean) => `Tide ${metres.toFixed(1)} m above chart datum, ${low ? "low water" : "falling"}`,
} as const;

/**
 * "Lower the stone" (chapter 3): its label and the reading it gives, which is also its value text for assistive
 * technology; the heights come from the model.
 */
export const stoneControl = {
  label: "Lower the stone",
  waiting: "Last stone not yet lifted",
  hanging: (metres: string) => `Hanging ${metres} m above its seat`,
  set: "Set in its seat",
} as const;

/** "Wind the clockwork" (components/CrankControl.tsx): its label and its value text, which the reading repeats. */
export const crankControl = {
  label: "Wind the clockwork",
  wound: (percent: number) => (percent <= 0 ? "Clockwork run down" : percent >= 100 ? "Clockwork fully wound" : `Clockwork wound ${percent} percent`),
} as const;

/**
 * Landfall's question (components/LandfallControl.tsx): the options name the lights by where they stand, from left to
 * right (lib/light.ts seaLights), and only assistive technology is told their rhythms, which a sighted visitor counts.
 * Each answer's line keeps to one line at 375 px.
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
  /** For a page without JavaScript: the light's place among the options and Holdfast's rhythm. */
  answer: (option: string, { group, period }: { group: number; period: number }) =>
    `${option} is Holdfast. It flashes ${timesWord(group)} every ${period} seconds, and neither of the others does.`,
} as const;

const countWords = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"] as const;
const timesWords = ["never", "once", "twice", "three times", "four times"] as const;

function countWord(count: number): string {
  return countWords[count] ?? String(count);
}

function lowerCount(count: number): string {
  return countWord(count).toLowerCase();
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
 * readingsAt). The range is the geographic range, never the nominal range of the notation.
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

/** Labels that point at the build (lib/beats.ts anchorSpans), with numbers from the model. */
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
  clockwork: (seconds: number) => `Clockwork, ${seconds} s a turn`,
  weight: (kilograms: number) => `Weight, ${(kilograms / 1000).toFixed(1)} t`,
} as const;

export const chapterTitles: Readonly<Record<ChapterId, string>> = {
  "low-water": "Low water",
  foundation: "Foundation",
  courses: "Courses",
  shaft: "The shaft",
  rooms: "Rooms",
  lantern: "Lantern and lens",
  climb: "The climb",
  night: "Night",
  "first-light": "First light",
  landfall: "Landfall",
  holdfast: "Holdfast",
};

export const roomTitles: Readonly<Record<RoomId, string>> = {
  store: "The store",
  kitchen: "The kitchen",
  bedroom: "The bedroom",
  sitting: "The sitting room",
  watch: "The watch room",
};

/**
 * A line of a chapter (components/Line.tsx). text: the engineer (roman); log: the keeper (italic), whose hour is the
 * story's at the line's moment (lib/beats.ts moments) and never stands here. The figures come from the model.
 */
export type LineCopy = { readonly kind: "text" | "log"; readonly text: (figures: Figures) => string };

export const lines = {
  bed: {
    kind: "text",
    text: ({ bed }) =>
      `A spring tide gives us ${Math.round(bed.minutes)} minutes down here. In them we cut the bed: ${bed.breadth.toFixed(1)} m across, level, ${bed.depth.toFixed(2)} m into the gneiss.`,
  },
  "first-course": {
    kind: "text",
    text: ({ firstCourse: { stones, lightest, heaviest } }) =>
      `We set the first course while the sea is out: ${stones} stones, ${lightest.toFixed(1)} to ${heaviest.toFixed(1)} t each.`,
  },
  flood: { kind: "log", text: () => "The sea comes back over the work. Nothing moves." },

  joints: {
    kind: "text",
    text: () => "Each stone is dovetailed to its neighbours and doweled to the course below. Nothing here is held by mortar alone.",
  },

  wall: {
    kind: "text",
    text: ({ wall }) =>
      `Above ${wall.solidCourses} solid courses we build the tower hollow. The wall is ${wall.atDoor.toFixed(1)} m thick at the door and ${wall.atTop.toFixed(2)} m under the gallery, because the sea strikes hardest low down.`,
  },
  stair: {
    kind: "text",
    text: ({ shaft }) =>
      `${shaft.treads} iron treads climb the wall. The tube on the axis, ${shaft.tube.toFixed(1)} m tall, is for the clockwork’s weight. All ${lowerCount(shaft.windows)} windows look away from the weather.`,
  },

  rooms: {
    kind: "text",
    text: ({ rooms }) =>
      `${countWord(rooms.count)} rooms, one above another, each ${rooms.breadth.toFixed(1)} m across. Coal, water and oil stand on the floors below them.`,
  },
  "store-log": {
    kind: "log",
    text: ({ rooms }) => `${countWord(rooms.casks)} casks and ${lowerCount(rooms.crates)} crates. They have to last until a boat can land.`,
  },
  "kitchen-log": { kind: "log", text: () => "The range is lit. Smoke finds the flue on the first try." },
  "bedroom-log": { kind: "log", text: () => "The bunks are curved to the wall. So is anyone who sleeps in them." },
  "sitting-log": {
    kind: "log",
    text: ({ rooms }) => `${countWord(rooms.armchairs)} armchairs and a table. The wind goes round the tower and finds no corner.`,
  },
  "watch-log": { kind: "log", text: () => "The desk stands under the north window. The barometer beside it is already falling." },
  closing: { kind: "text", text: () => "The wall closes over the rooms. From the sea none of them shows." },

  gallery: {
    kind: "text",
    text: ({ gallery }) => `The gallery stands ${gallery.toFixed(1)} m above high water. On it goes the lantern: bronze, glass and a copper dome.`,
  },
  lens: {
    kind: "text",
    text: ({ lens }) =>
      `We build the lens ring by ring round the lamp. ${countWord(lens.panels)} bullseye panels, ${lens.rings} rings of prisms to each, bend its light into ${lowerCount(lens.panels)} level beams.`,
  },

  "climb-door": { kind: "log", text: () => "In through the door with the hand lamp. Behind the wall the wind stops." },
  "climb-stair": { kind: "log", text: ({ shaft }) => `${shaft.treads} treads. One hand on the rail, one on the lamp.` },
  "climb-window": { kind: "log", text: () => "A window. The sea has gone grey." },
  "climb-kitchen": { kind: "log", text: () => "The kitchen is still warm. The bunks are made and cold." },
  "climb-sitting": { kind: "log", text: ({ rooms }) => `${countWord(rooms.armchairs)} armchairs. Nobody has sat in them yet.` },
  "climb-watch": { kind: "log", text: () => "The watch room. The barometer is still falling." },
  "climb-lens": { kind: "log", text: () => "Past the clockwork, into the lens. Every prism holds its own piece of the dusk." },

  dark: {
    kind: "text",
    text: ({ stones }) => `The tower is finished and dark. ${grouped(stones)} stones, and no ship can see one of them.`,
  },

  winding: {
    kind: "text",
    text: ({ weight }) =>
      `A weight of ${weight.tonnes.toFixed(1)} t hangs in the tube. Winding lifts it ${Math.round(weight.travel)} m. As it falls again, it turns the lens.`,
  },
  rhythm: {
    kind: "text",
    text: ({ lens }) =>
      `${countWord(lens.panels)} white flashes every ${lens.turn} seconds. The chart writes it Fl(${lens.panels})\u00A0W\u00A0${lens.turn}s, and a ship knows the tower by it.`,
  },

  offing: { kind: "text", text: () => "From the sea a tower is only its light, and a light is only its rhythm." },

  calm: { kind: "log", text: () => "The storm has passed. The light keeps its rhythm." },
} as const satisfies Readonly<Record<string, LineCopy>>;

export type LineId = keyof typeof lines;

/** Every line in the page's order. */
export const lineIds = Object.keys(lines).filter((id): id is LineId => id in lines);
