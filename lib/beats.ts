import type { LanternGroup } from "@/lib/lighthouse/lantern";
import { sample, smoothstep, type Key } from "@/lib/track";

/** Numbers shared by the DOM and the scene. Scene timing builds on these in scene/direction.ts. */

export const chapterIds = [
  "low-water",
  "foundation",
  "courses",
  "shaft",
  "rooms",
  "lantern",
  "climb",
  "night",
  "first-light",
  "landfall",
  "holdfast",
] as const;

export type ChapterId = (typeof chapterIds)[number];

export function isChapterId(value: string | undefined): value is ChapterId {
  return chapterIds.some((id) => id === value);
}

/** Chapter lengths in screen heights of scroll (docs/ART_DIRECTION.md, Chapters). */
const long = 3.25;
/**
 * Rooms is long plus two screen heights: the rooms are furnished and the camera pulls back over the first `long`, the
 * tower closes over the next screen height, and over the last the camera starts toward the top, the text changing on the
 * way (docs/ART_DIRECTION.md, Chapters).
 */
const roomsScreens = { furnished: long, closing: 1, change: 1 } as const;
/**
 * First light is long with the keeper's winding three times as long (the owner's choice after phase 6a, step 7b): the
 * camera rises and zooms on the weight (as in a long chapter, 0.15 of it), the visitor's window to wind first (0.31,
 * one screen height), then the keeper's winding, from where the weight starts to rise to where it stands under the
 * deck (three times its 0.18 of a long chapter), then the climax and the tower's closing (as in a long chapter, its last
 * 0.36). Nothing else in the site changes length.
 */
const firstLightScreens = { rise: 0.15 * long, visitor: 0.31 * long, keeper: 3 * 0.18 * long, after: 0.36 * long } as const;
/**
 * Landfall is long with the way from the lit tower out to the ship's rail twice as long (the owner's choice after phase
 * 7a, step 3): the way (scene/direction.ts), the visitor at the rail, and the start of the way back to the chapter's end;
 * without an answer the ship turns over `turn`, counted from the arrival at the rail.
 */
const landfallScreens = { wayOut: 1.8, aboard: 1.895, turn: [1.44, 1.8625], after: 0.455 } as const;
/**
 * The way back from the ship's rail to the tower (scene/direction.ts), in screen heights: it starts in Landfall's
 * `after` and runs on into Holdfast, which is long plus the 0.9 by which the owner had the way made twice as slow after
 * phase 7a, step 4, so nothing else changes length, and the 0.55 by which the storm then stands whole for 1.2 instead of
 * 0.65 (phase 7c, step 6e): a visitor who only scrolls has time to see it break.
 */
export const wayBackScreens = 1.8;
const holdfastScreens = { base: long + 0.9, storm: 0.55 } as const;
const lengthOf = {
  short: 1.5,
  medium: 2.25,
  long,
  twiceLong: 2 * long,
  longClosing: roomsScreens.furnished + roomsScreens.closing + roomsScreens.change,
  firstLight: firstLightScreens.rise + firstLightScreens.visitor + firstLightScreens.keeper + firstLightScreens.after,
  landfall: landfallScreens.wayOut + landfallScreens.aboard + landfallScreens.after,
  holdfast: holdfastScreens.base + holdfastScreens.storm,
} as const;

export const chapterLength: Readonly<Record<ChapterId, number>> = {
  "low-water": lengthOf.short,
  foundation: lengthOf.long,
  courses: lengthOf.long,
  shaft: lengthOf.medium,
  rooms: lengthOf.longClosing,
  lantern: lengthOf.long,
  climb: lengthOf.twiceLong,
  night: lengthOf.medium,
  "first-light": lengthOf.firstLight,
  landfall: lengthOf.landfall,
  holdfast: lengthOf.holdfast,
};

export const chapterCount = chapterIds.length;

/** The story position runs from 0 to chapterCount: the chapter index plus the fraction of the chapter. */
export const storyEnd = chapterCount;

export function at(chapter: ChapterId, fraction: number): number {
  return chapterIds.indexOf(chapter) + fraction;
}

/**
 * The story position of a fraction of Rooms' furnished part, its first `long` screen heights: every event of the
 * furnishing and the pull-back keeps its scroll offset from the chapter's start (build.storeys, anchorSpans and
 * keyState.rooms below; scene/direction.ts).
 */
export function roomsAt(fraction: number): number {
  return at("rooms", (fraction * roomsScreens.furnished) / lengthOf.longClosing);
}

/** The story position this many screen heights of scroll into First light. */
function firstLightAt(screens: number): number {
  return at("first-light", screens / lengthOf.firstLight);
}

/** The story position this many screen heights of scroll after the arrival at the ship's rail in Landfall. */
function aboardAt(screens: number): number {
  return at("landfall", (landfallScreens.wayOut + screens) / lengthOf.landfall);
}

/** The share of Holdfast's base length at which the storm starts to pass. */
const stormPasses = 0.48;

/**
 * The story position of a fraction of Holdfast's base length: the way in and the storm's coming keep their scroll offset
 * from the chapter's start, and from where the storm starts to pass everything follows after the length it was given.
 */
export function holdfastAt(fraction: number): number {
  const added = fraction < stormPasses ? 0 : holdfastScreens.storm;
  return at("holdfast", (fraction * holdfastScreens.base + added) / lengthOf.holdfast);
}

/** Where the keeper has wound the clockwork full, in screen heights into First light. */
const firstLightWound = firstLightScreens.rise + firstLightScreens.visitor + firstLightScreens.keeper;

/** The tower closes over this span, after Rooms' pull-back, while its text stands (scene/direction.ts). */
export const towerClosing = [roomsAt(1), at("rooms", (roomsScreens.furnished + roomsScreens.closing) / lengthOf.longClosing)] as const;

/**
 * After First light's climax the tower closes again the same way, over the chapter's last screen height, while the camera
 * still holds the whole tower (scene/direction.ts).
 */
export const towerSweep = [firstLightAt(lengthOf.firstLight - 1), at("first-light", 1)] as const;

export function chapterIndexAt(position: number): number {
  return Math.min(Math.max(Math.floor(position), 0), chapterCount - 1);
}

/** Screen heights of scroll from story position `from` to `to`, chapter by chapter. */
export function screensBetween(from: number, to: number): number {
  let screens = 0;
  for (let index = Math.floor(from); index < to; index += 1) {
    const span = Math.min(to, index + 1) - Math.max(from, index);
    const id = chapterIds[index];
    if (span > 0 && id) screens += span * chapterLength[id];
  }
  return screens;
}

const before = Number.NEGATIVE_INFINITY;
const onward = Number.POSITIVE_INFINITY;

/**
 * Where the texts change while the chapters are pinned (docs/ART_DIRECTION.md, Layout and framing), in screen heights of
 * scroll before each chapter's start: there the text before it leaves and, once that is gone, its own enters in its
 * place. Each lies where the scene has finished what the leaving text speaks of (Courses' stays until the stone has set
 * itself, Landfall's until the story has turned the ship), at most half a screen height early, so the new text stands
 * when its chapter begins. The last text leaves as the footer scrolls in over the story's last screen height.
 */
const textComes: Readonly<Record<Exclude<ChapterId, "low-water">, number>> = {
  foundation: 0.15,
  courses: 0.3,
  shaft: 0.35,
  rooms: 0.2,
  lantern: 0.5,
  climb: 0.3,
  night: 0.1,
  "first-light": 0.5,
  landfall: 0.2,
  holdfast: 0.42,
};
const lastTextLeaves = 0.65;

function textStart(chapter: ChapterId): number {
  if (chapter === "low-water") return before;
  const previous = chapterIds[chapterIds.indexOf(chapter) - 1];
  return previous ? at(previous, 1 - textComes[chapter] / chapterLength[previous]) : before;
}

/** The span of the story over which a chapter's text stands while the chapters are pinned. */
export function textSpan(chapter: ChapterId): readonly [from: number, to: number] {
  const next = chapterIds[chapterIds.indexOf(chapter) + 1];
  return [textStart(chapter), next ? textStart(next) : at(chapter, 1 - lastTextLeaves / chapterLength[chapter])];
}

const textStarts: readonly number[] = chapterIds.map(textStart);

/** The chapter whose text stands at a story position, or stood last. */
export function textChapterAt(position: number): ChapterId {
  let index = 0;
  while (position >= (textStarts[index + 1] ?? onward)) index += 1;
  return chapterIds[index] ?? "low-water";
}

/** Screen heights of scroll over which a text's hold on the sky (textShareAt) comes before it enters and goes after it leaves. */
const textShareTurn = 0.25;

/**
 * How far a pinned chapter's text counts for the scene, whose glow gives way where text stands before the horizon: whole
 * over its span, eased in and out round it by the scroll, so the sky never changes at once where the texts do.
 */
export function textShareAt(chapter: ChapterId, position: number): number {
  const [from, to] = textSpan(chapter);
  const away = position < from ? screensBetween(position, from) : position >= to ? screensBetween(to, position) : 0;
  return 1 - smoothstep(0, textShareTurn, away);
}

/** Where a chapter's text sits (docs/ART_DIRECTION.md, Chapters); the scene keeps its horizon behind it in the page colour. */
export type Placement = "side" | "centre" | "bottom" | "closing";

export const chapterPlacement: Readonly<Record<ChapterId, Placement>> = {
  "low-water": "side",
  foundation: "side",
  courses: "side",
  shaft: "side",
  rooms: "side",
  lantern: "side",
  climb: "centre",
  night: "side",
  "first-light": "side",
  landfall: "bottom",
  holdfast: "closing",
};

/** Layout thresholds; app/globals.css repeats them in the wide: variant and the motion media query. */
export const layout = {
  /** width / height at or above which a screen is wide (text left, subject right). */
  wideAspect: 1,
  /** Below it a wide screen's right margin, with the chapter scale, comes over the lantern's railing (railingScrim). */
  railingAspect: 1.5,
  /** Below this width in CSS pixels a wide screen's sound button reaches out of the scrim at its right edge (cornerScrim). */
  cornerWidth: 1440,
  /** Screens shorter than this get still frames and no pins, like reduced motion. */
  stillBelowHeight: 560,
} as const;

/** Pins and smooth scroll run only when this matches. */
export const motionQuery = `(prefers-reduced-motion: no-preference) and (min-height: ${layout.stillBelowHeight}px)`;

/**
 * Holdfast's storm (docs/ART_DIRECTION.md, Signature moments 7), as spans of the story: the sky closes first, then the
 * sea rises; it stands whole from where the way back from the ship ends (thresholds.tower) until it passes, and then the
 * calm holds to the end (scene/direction.ts stormAt).
 */
export const storm = {
  closes: [holdfastAt(0.02), holdfastAt(0.25)],
  rises: [holdfastAt(0.18), holdfastAt(0.31)],
  passes: [holdfastAt(stormPasses), holdfastAt(0.69)],
} as const;

/** Holdfast's hours run evenly over its base length to 02:10 at the calm; while the storm stands they run slower. */
const holdfastHour = (fraction: number) => 23.5 + ((26 + 1 / 6 - 23.5) * fraction) / 0.69;
const stormWhole = (wayBackScreens - landfallScreens.after) / holdfastScreens.base;

/** Time of day in hours, from the Time column of the chapter table; past 24 is after midnight. */
const timeKeys: readonly Key[] = [
  [at("low-water", 0), 5.7],
  [at("foundation", 0), 7.2],
  [at("courses", 0), 8.75],
  [at("shaft", 0), 10.75],
  [at("rooms", 0), 14],
  // Every room keeps its hour; the light holds through the closing and the text's change.
  [roomsAt(1), 17.6],
  [at("lantern", 0), 17.6],
  [at("climb", 0), 19.3],
  [at("night", 0), 20.6],
  [at("first-light", 0), 21.5],
  [at("landfall", 0), 22.5],
  [at("holdfast", 0), holdfastHour(0)],
  [holdfastAt(stormWhole), holdfastHour(stormWhole)],
  [storm.passes[0], holdfastHour(stormPasses)],
  // 02:10, the keeper's log line once the storm has passed; the last frame keeps its hour.
  [storm.passes[1], holdfastHour(0.69)],
];

export function timeOfDay(position: number): number {
  return sample(timeKeys, position, "linear");
}

/** Hours over which the page turns from sea-fog to night-water (sunset through dusk). */
export const dusk = { start: 18, end: 20.8 } as const;

/** 0 by day, 1 by night: how far the page colour has moved from sea-fog into night-water. */
export function nightMix(hours: number): number {
  const h = hours % 24;
  if (h < 12) return 1 - smoothstep(4, 5, h);
  return smoothstep(dusk.start, dusk.end, h);
}

/** The tide has stopped falling here: low water stands, and the hero's reading says so (components/TideReading.tsx). */
export const lowWaterStands = at("low-water", 0.8);

/**
 * Tide level: 0 at low water, 1 at high water. High water stands 0.6 of a chapter before the story starts, so the
 * first frame finds the tide already falling at speed, with the reef's crown awash.
 */
const tideKeys: readonly Key[] = [
  [at("low-water", -0.6), 1],
  [lowWaterStands, 0.06],
  [at("foundation", 0.55), 0.05],
  [at("foundation", 0.75), 0.85],
  [at("foundation", 0.93), 0.06],
  [at("courses", 1), 0.45],
  [at("shaft", 1), 0.6],
  [roomsAt(1), 0.55],
  [at("rooms", 1), 0.55],
  [at("lantern", 1), 0.5],
  [at("climb", 1), 0.6],
  [at("night", 1), 0.7],
  [at("first-light", 1), 0.75],
  [at("landfall", 1), 0.8],
  // High water through the storm; by the calm the reef lies just awash.
  [holdfastAt(0.35), 1],
  [storm.passes[0], 1],
  [storm.passes[1], 0.66],
];

export function tide(position: number): number {
  return sample(tideKeys, position);
}

/** Sea state: the factor on every wave's height (lib/lighthouse/sea.ts). A calm dawn, a moderate swell by day, the storm, a low swell after it. */
const seaStateKeys: readonly Key[] = [
  [at("low-water", 0), 0.8],
  [at("courses", 0), 1],
  [storm.rises[0], 1],
  [storm.rises[1], 1.8],
  [storm.passes[0], 1.8],
  [storm.passes[1], 0.6],
];

export function seaState(position: number): number {
  return sample(seaStateKeys, position);
}

/**
 * The climb's three stills for reduced motion (docs/ART_DIRECTION.md, Signature moments 3; phase 12): at the door,
 * where the orbit comes to rest on its axis and the rail takes over (scene/direction.ts); on the stair, the chapter's
 * key state; and inside the lens, half round the lamp with the bullseyes beyond it.
 */
export const climbStills = {
  door: at("climb", 0.11),
  stair: at("climb", 0.678),
  lens: at("climb", 0.95),
} as const;

/**
 * Night's still (docs/ART_DIRECTION.md, Signature moments 4): the pull-back out through the central bullseye ends here,
 * on the finished, dark tower in section, while the chapter's text stands; the camera holds it to the chapter's end
 * (scene/direction.ts).
 */
export const nightStill = at("night", 0.52);

/**
 * Holdfast's two stills for reduced motion (docs/ART_DIRECTION.md, Signature moments 7; phase 12): the storm whole, and
 * the calm after it, the last frame and the chapter's key state.
 */
export const holdfastStills = { storm: holdfastAt(0.4), calm: holdfastAt(0.74) } as const;

/**
 * Each chapter's key state: the story position whose frame stands for the chapter as a still (reduced motion and
 * short screens, docs/ART_DIRECTION.md, Variants). Each scene phase adds the chapters it builds.
 */
export const keyState: Readonly<Partial<Record<ChapterId, number>>> = {
  /** Low water: the reef stands clear of the falling tide and the thinning fog. */
  "low-water": at("low-water", 0.8),
  /** Foundation: the first course lies set in the bed, the cut open, before the flood returns. */
  foundation: at("foundation", 0.53),
  /** Courses: the solid base complete, its closing stone set, seen from above with the section below. */
  courses: at("courses", 0.9),
  /** The shaft: complete to the deck, its stair, beams and tube set, seen from above into the cut. */
  shaft: at("shaft", 0.95),
  /** Rooms: all five rooms furnished, the camera pulled back from the watch room to see them in section. */
  rooms: roomsAt(0.99),
  /** Lantern and lens: the top finished, the lens's frame, the clockwork and the lamp in place, seen at the afterglow from the lantern shot. */
  lantern: at("lantern", 0.95),
  /** The climb: on the stair coming up into the sitting room, the look turned toward its armchairs and table round the weight tube, the stair climbing the wall beside them (climbStills.stair). */
  climb: climbStills.stair,
  /** Night: the finished, dark tower in section, seen straight into the cut after the pull-back out of the lens (nightStill). */
  night: nightStill,
  /** First light: the clockwork wound full by the keeper (thresholds.crankAutoWound), the weight under the deck. */
  "first-light": firstLightAt(firstLightWound + 0.02 * long),
  /** Landfall: at the ship's rail, the three lights over the swell and the question open, before the story turns the ship (thresholds.landfallTurn). */
  landfall: at("landfall", 0.6),
  /** Holdfast: the calm after the storm, the last frame, the whole tower under its beams (holdfastStills.calm). */
  holdfast: holdfastStills.calm,
};

/**
 * The build schedule, shared by the scene and the readings: the story spans in which courses are laid. Within a
 * course the model gives the laying order (lib/lighthouse/tower.ts), and lib/build.ts turns both into each stone's
 * arrival.
 */
export const build: {
  /**
   * The first course is laid into the bed while the sea is out (the flood returns from Foundation 0.55), slowly
   * enough to follow stone by stone: each stone's lift, place and set takes this share of the course's span.
   */
  readonly firstCourse: { readonly span: readonly [from: number, to: number]; readonly stoneShare: number };
  /** The rest of the solid base, one course after another up to its closing stone, as a time-lapse. */
  readonly solidBase: { readonly span: readonly [from: number, to: number]; readonly stoneShare: number };
  /** The closing stone is lifted and placed over this span, ending where it hangs (thresholds.stoneAutoStart). */
  readonly closingLift: number;
  /**
   * The shaft, one course after another up to the gallery deck, as a time-lapse; the stair's treads, the floors' beams
   * and the weight tube arrive with the courses that hold them (lib/build.ts).
   */
  readonly shaft: { readonly span: readonly [from: number, to: number]; readonly stoneShare: number };
  /**
   * Rooms, by storey from the entrance up (lib/lighthouse/interior.ts storeyIds): the span in which its floor is laid
   * (none for the entrance, which stands on the solid base) and the span in which it is furnished, item by item.
   */
  readonly storeys: readonly { readonly floor?: readonly [from: number, to: number]; readonly furnish: readonly [from: number, to: number] }[];
  /** Each board of a floor arrives over this share of its floor's span, in the floor's laying order. */
  readonly boardShare: number;
  /**
   * A storey's furniture arrives item by item in its laying order (lib/lighthouse/rooms.ts): each item over this many
   * of the equal shares its furnish span gives each item, so the next starts as one settles.
   */
  readonly itemShares: number;
  /**
   * Lantern and lens, group by group (lib/lighthouse/lantern.ts lanternGroups): the deck, the gallery's cornice and
   * railing, the lantern's bronze frame, its glazing and its dome; the crane leaves once the dome is on
   * (scene/direction.ts); then the pedestal, the lens ring by ring, the clockwork and the lamp. Each group's parts
   * arrive in its laying order, each over `share` of the group's span.
   */
  readonly lantern: Readonly<Record<LanternGroup, { readonly span: readonly [from: number, to: number]; readonly share: number }>>;
} = {
  firstCourse: { span: [at("foundation", 0.32), at("foundation", 0.52)], stoneShare: 0.12 },
  solidBase: { span: [at("foundation", 0.97), at("courses", 0.56)], stoneShare: 0.22 },
  closingLift: 0.05,
  shaft: { span: [at("shaft", 0.04), at("shaft", 0.86)], stoneShare: 0.22 },
  storeys: [
    { furnish: [roomsAt(0), roomsAt(0.04)] },
    { floor: [roomsAt(0), roomsAt(0.03)], furnish: [roomsAt(0.03), roomsAt(0.07)] },
    { floor: [roomsAt(0.04), roomsAt(0.07)], furnish: [roomsAt(0.07), roomsAt(0.11)] },
    { floor: [roomsAt(0.1), roomsAt(0.13)], furnish: [roomsAt(0.13), roomsAt(0.27)] },
    { floor: [roomsAt(0.27), roomsAt(0.3)], furnish: [roomsAt(0.3), roomsAt(0.45)] },
    { floor: [roomsAt(0.45), roomsAt(0.48)], furnish: [roomsAt(0.48), roomsAt(0.62)] },
    { floor: [roomsAt(0.62), roomsAt(0.65)], furnish: [roomsAt(0.65), roomsAt(0.79)] },
    { floor: [roomsAt(0.79), roomsAt(0.82)], furnish: [roomsAt(0.82), roomsAt(0.95)] },
  ],
  boardShare: 0.3,
  itemShares: 1.25,
  lantern: {
    deck: { span: [at("lantern", 0.02), at("lantern", 0.08)], share: 0.3 },
    cornice: { span: [at("lantern", 0.08), at("lantern", 0.15)], share: 0.15 },
    railing: { span: [at("lantern", 0.15), at("lantern", 0.2)], share: 0.2 },
    frame: { span: [at("lantern", 0.2), at("lantern", 0.3)], share: 0.15 },
    glazing: { span: [at("lantern", 0.3), at("lantern", 0.36)], share: 0.2 },
    dome: { span: [at("lantern", 0.36), at("lantern", 0.45)], share: 0.2 },
    pedestal: { span: [at("lantern", 0.5), at("lantern", 0.54)], share: 0.3 },
    // Ring by ring: each takes a little more than its equal share of the 22 steps, so the next starts as one settles.
    lens: { span: [at("lantern", 0.54), at("lantern", 0.8)], share: 1.25 / 22 },
    clockwork: { span: [at("lantern", 0.8), at("lantern", 0.9)], share: 1.25 / 8 },
    lamp: { span: [at("lantern", 0.9), at("lantern", 0.93)], share: 0.6 },
  },
};

/**
 * The climax (docs/ART_DIRECTION.md, Signature moments 5), shared by the scene's flash (scene/direction.ts flashLevel)
 * and First light's title (components/FirstLightTitle.tsx): the flash dies away on the flash curve over `decay`
 * seconds from the moment the winding is full, and the title reaches full weight over the same.
 */
export const climax = { decay: 4 } as const;

/**
 * The visitor's right answer in Landfall turns the ship toward safe water over this many seconds (lib/build.ts
 * shipTurnAt); the owner's choice over 6.
 */
export const shipTurn = { seconds: 3 } as const;

/**
 * After that turn the ship makes way (lib/build.ts shipAheadAt): she gathers it over `gather` seconds to `speed` metres
 * a second, her bow rising by `lift` radians, sails on while the page takes the visitor to the tower, and glides to
 * rest behind them.
 */
export const shipWay = { gather: 2, sail: 3, rest: 4, speed: 10, lift: (3.5 * Math.PI) / 180 } as const;

/**
 * Once she has gathered way the page scrolls itself to the tower (thresholds.tower) over `seconds`, the share `aboard`
 * of them for what is left of the scroll at the rail, where the camera does not move.
 */
export const shipPassage = { seconds: 3, aboard: 0.25 } as const;

/** Story positions of the moments both layers act on. */
export const thresholds = {
  /** Without input the hanging stone starts lowering itself here and is set by stoneAutoSet. */
  stoneAutoStart: at("courses", 0.6),
  stoneAutoSet: at("courses", 0.85),
  /**
   * "Wind the clockwork" answers from crankEnabled, where First light's camera has risen to the focal plane's height
   * and zoomed on the weight (about half a screen height of scroll into the chapter; scene/direction.ts); without input
   * the keeper winds it from crankAutoStart and it is full at crankAutoWound (about 1.75 screen heights later), while
   * the chapter's text stands, so the climax changes a title on screen.
   * The visitor's window before the keeper starts is about one screen height of scroll (firstLightScreens).
   */
  crankEnabled: firstLightAt(firstLightScreens.rise),
  crankAutoStart: firstLightAt(firstLightScreens.rise + firstLightScreens.visitor),
  crankAutoWound: firstLightAt(firstLightWound),
  /**
   * Landfall: the visitor stands at the ship's rail from here to here, after the way out and before the way back
   * (scene/direction.ts); the question is answered meanwhile, and without an answer the ship turns over landfallTurn.
   */
  aboard: [aboardAt(0), aboardAt(landfallScreens.aboard)],
  landfallTurn: [aboardAt(landfallScreens.turn[0]), aboardAt(landfallScreens.turn[1])],
  /** Holdfast: the way back from the ship ends here, on the whole tower. */
  tower: holdfastAt(stormWhole),
  /** Holdfast: the storm has passed; the keeper's log line shows from here on (moments.calm). */
  calm: storm.passes[1],
} as const;

/**
 * Labels that point at the build (components/AnchorLabel.tsx): the scene projects each one's point into store.anchors
 * (scene/Anchors.tsx) and the label shows over its span of the story.
 */
export const anchorIds = [
  "bed",
  "first-course",
  "door",
  "stair",
  "weight-tube",
  "windows",
  "casks",
  "range",
  "bunks",
  "armchairs",
  "desk",
  "clockwork",
  "weight",
] as const;

export type AnchorId = (typeof anchorIds)[number];

/**
 * Each label's span. A span starts after its part is set (lib/build.ts) and ends before the camera loses the part or
 * the next label takes over; at most two show at once. The shaft's and the rooms' spans were chosen by projecting each
 * point with scene/direction.ts shotAt, clear of the text columns at 375 to 1920 px.
 */
export const anchorSpans: Readonly<Record<AnchorId, readonly [from: number, to: number]>> = {
  /** The bed, from while it is cut until its first course is laid. */
  bed: [at("foundation", 0.28), build.firstCourse.span[1]],
  /** The first course, from when it is laid until Foundation's text leaves, just before the next course starts over it. */
  "first-course": [build.firstCourse.span[1] + 0.02, textSpan("foundation")[1]],
  /** The door, once the stone bridging it is laid (shaft 0.098), while the camera looks into the entrance storey. */
  door: [at("shaft", 0.1), at("shaft", 0.27)],
  /** The stair, on the water storey's flight across the back wall (set by shaft 0.264), while the camera rises past it. */
  stair: [at("shaft", 0.28), at("shaft", 0.56)],
  /** The weight tube, on its store storey's length (set by shaft 0.457), while the camera rises past it. */
  "weight-tube": [at("shaft", 0.47), at("shaft", 0.72)],
  /** The windows, on the bedroom's in the kept half, once the shaft is complete, to the chapter's end. */
  windows: [at("shaft", 0.87), at("shaft", 1)],
  /** In Rooms one label a room, on an item of the kept half once it is set (lib/build.ts itemArrival). The casks, on the store's second (set by roomsAt(0.175)), until the camera has risen to the kitchen. */
  casks: [roomsAt(0.18), roomsAt(0.28)],
  /** The range (set by roomsAt(0.331)), until its room's furnishing ends. */
  range: [roomsAt(0.335), roomsAt(0.45)],
  /** The bunks, on the lower one (set by roomsAt(0.524)), until its room's furnishing ends. */
  bunks: [roomsAt(0.53), roomsAt(0.62)],
  /** The armchairs, on the first (set by roomsAt(0.685)), until its room's furnishing ends. */
  armchairs: [roomsAt(0.69), roomsAt(0.79)],
  /** The desk (set by roomsAt(0.847)), into the pull-back, ending before the chapter's key state. */
  desk: [roomsAt(0.85), roomsAt(0.97)],
  /** In The climb, the clockwork's governor once the eye has come up through the deck's hatch and sees it past the pedestal's columns, until it comes down behind the text. */
  clockwork: [at("climb", 0.84), at("climb", 0.866)],
  /** In First light, the clockwork's weight on its middle as it rises (scene/Anchors.tsx), from when the crank answers until the lamp lights at a third of the winding (components/AnchorLabel.tsx shownWhile). */
  weight: [thresholds.crankEnabled, firstLightAt(firstLightWound + 0.05 * long)],
};

/** The five rooms, from the lowest up (lib/lighthouse/interior.ts storeyIds). */
export const roomIds = ["store", "kitchen", "bedroom", "sitting", "watch"] as const;

export type RoomId = (typeof roomIds)[number];

/** A line, a room or a question that shows only while the scene shows what it speaks of. */
export type MomentId =
  | RoomId
  | `${RoomId}-log`
  | "first-course"
  | "flood"
  | "stair"
  | "rooms"
  | "closing"
  | "lens"
  | "climb-title"
  | "climb-door"
  | "climb-stair"
  | "climb-window"
  | "climb-kitchen"
  | "climb-sitting"
  | "climb-watch"
  | "climb-lens"
  | "dark"
  | "winding"
  | "rhythm"
  | "offing"
  | "question"
  | "calm";

/**
 * When each line shows (docs/ART_DIRECTION.md, Layout and framing; components/TextMotion.tsx): from the first story position
 * to the second, while its chapter's text stands (textSpan). In a place where lines take turns (Rooms, The climb, First
 * light, Landfall) the first enters with the chapter's text and the last leaves with it; elsewhere a line joins those
 * above it and stays. A log line's hour is the story's at its start.
 */
export const moments: Readonly<Record<MomentId, readonly [from: number, to: number]>> = {
  "first-course": [build.firstCourse.span[0], onward],
  /** The flood covers the first course (tide). */
  flood: [at("foundation", 0.65), onward],
  stair: [anchorSpans.stair[0], onward],
  rooms: [before, roomsAt(0.1)],
  /** Each room from while its floor is laid until the next one's; its log line once the item its label names is set. */
  store: [roomsAt(0.1), roomsAt(0.27)],
  "store-log": [anchorSpans.casks[0], onward],
  kitchen: [roomsAt(0.27), roomsAt(0.45)],
  "kitchen-log": [anchorSpans.range[0], onward],
  bedroom: [roomsAt(0.45), roomsAt(0.62)],
  "bedroom-log": [anchorSpans.bunks[0], onward],
  sitting: [roomsAt(0.62), roomsAt(0.79)],
  "sitting-log": [anchorSpans.armchairs[0], onward],
  watch: [roomsAt(0.79), roomsAt(1.06)],
  "watch-log": [anchorSpans.desk[0], onward],
  /** The tower's other half fades in (towerClosing). */
  closing: [roomsAt(1.06), onward],
  lens: [build.lantern.lens.span[0], onward],
  /** The title once the camera has left the lantern, which stands alone until then, until the rail camera takes over at the door (climbStills.door), then a line for each place it passes (scene/direction.ts). */
  "climb-title": [at("climb", 0), at("climb", 0.14)],
  "climb-door": [at("climb", 0.14), at("climb", 0.24)],
  "climb-stair": [at("climb", 0.25), at("climb", 0.33)],
  "climb-window": [at("climb", 0.335), at("climb", 0.465)],
  "climb-kitchen": [at("climb", 0.475), at("climb", 0.645)],
  "climb-sitting": [at("climb", 0.66), at("climb", 0.745)],
  "climb-watch": [at("climb", 0.755), at("climb", 0.825)],
  /** Not until the clockwork's front plate, which glares in the hand lamp behind the text's place, has turned dark. */
  "climb-lens": [at("climb", 0.855), onward],
  /** The whole tower stands in the frame, coming down from the lantern. */
  dark: [at("night", 0.2), onward],
  /** These two follow the winding, not the story alone (lib/texts.ts shownWhile). */
  winding: [before, onward],
  rhythm: [before, onward],
  offing: [before, at("landfall", 0.4)],
  /** Just before the visitor stands at the rail, where it can be answered (thresholds.aboard). */
  question: [at("landfall", 0.415), onward],
  calm: [thresholds.calm, onward],
};

export function isMomentId(value: string): value is MomentId {
  return value in moments;
}

/** The scrims behind the text (components/Scrim.tsx): fog, the page colour, under chart-ink; deeper water, night-water, under lamp. */
export const scrimTones = ["fog", "water"] as const;

export type ScrimTone = (typeof scrimTones)[number];

type TextScrim = { readonly tone: ScrimTone; readonly strength: readonly Key[] };

const noScrim: TextScrim = { tone: "water", strength: [[0, 0]] };

/**
 * The scrim behind each chapter's text, by the screen's shape: its tone and its strength where it is whole, over the
 * story while that text stands: just enough that it reads (docs/ART_DIRECTION.md, Page tone and palette). Where the texts
 * change (textSpan) one scrim goes over to the next in time.
 */
export const scrims: Readonly<Record<"wide" | "portrait", Readonly<Record<ChapterId, TextScrim>>>> = {
  wide: {
    "low-water": {
      tone: "fog",
      strength: [
        [at("low-water", 0.3), 0],
        [at("low-water", 0.6), 0.52],
      ],
    },
    foundation: {
      tone: "fog",
      strength: [
        [at("foundation", 0.5), 0.52],
        // The last line stands over the reef and the crane's shadow.
        [at("foundation", 0.65), 0.57],
      ],
    },
    courses: {
      tone: "water",
      strength: [
        // The bright morning sea and its surf stand behind the text first, then the reef passes behind the readings and the control.
        [at("courses", 0), 1],
        [at("courses", 0.12), 0.92],
        [at("courses", 0.35), 0.7],
      ],
    },
    shaft: {
      tone: "water",
      strength: [
        [at("shaft", 0), 0.7],
        // The surf round the reef stands behind the rows' ends.
        [at("shaft", 0.15), 0.85],
        [at("shaft", 0.5), 0.85],
        [at("shaft", 0.85), 0.62],
      ],
    },
    rooms: { tone: "water", strength: [[at("rooms", 0), 0.62]] },
    lantern: {
      tone: "water",
      strength: [
        [at("lantern", 0.05), 0.62],
        // The camera levels out and the bright evening sky comes behind the text.
        [at("lantern", 0.3), 0.89],
      ],
    },
    climb: {
      tone: "water",
      strength: [
        [at("lantern", 0.85), 0.89],
        [at("climb", 0.1), 0],
      ],
    },
    night: noScrim,
    "first-light": {
      tone: "water",
      strength: [
        // The zoom on the weight brings the moonlit foam behind the light label, until the keeper's winding widens it again.
        [at("first-light", 0.02), 0],
        [at("first-light", 0.07), 0.55],
        [at("first-light", 0.36), 0.55],
        [at("first-light", 0.46), 0],
      ],
    },
    landfall: noScrim,
    holdfast: noScrim,
  },
  portrait: {
    "low-water": {
      tone: "fog",
      strength: [
        [at("low-water", 0.3), 0.5],
        // The falling tide lays the dark sea bare of its fog behind the text.
        [at("low-water", 0.7), 0.6],
      ],
    },
    foundation: { tone: "water", strength: [[at("foundation", 0), 0.58], [at("foundation", 0.7), 0.5]] },
    courses: {
      tone: "water",
      strength: [
        // The tower's sunlit side stands behind the text.
        [at("courses", 0.3), 0.94],
        [at("courses", 0.45), 0.92],
      ],
    },
    shaft: { tone: "water", strength: [[at("shaft", 0.4), 0.75], [at("shaft", 0.6), 0.8]] },
    rooms: { tone: "water", strength: [[at("rooms", 0), 0.7], [at("rooms", 0.1), 0.55], [at("rooms", 0.45), 0.61], [at("rooms", 0.8), 0.66]] },
    lantern: { tone: "water", strength: [[at("lantern", 0.15), 0.61], [at("lantern", 0.9), 0.55]] },
    climb: { tone: "water", strength: [[at("climb", 0.1), 0.15]] },
    night: { tone: "water", strength: [[at("night", 0), 0.2]] },
    // The zoom brings the tower's foot and the moonlit foam behind the text.
    "first-light": { tone: "water", strength: [[at("first-light", 0.1), 0.6]] },
    // The reef's foam under the tower stands behind the text until the camera has left it.
    landfall: { tone: "water", strength: [[at("landfall", 0), 0.45], [at("landfall", 0.1), 0.2]] },
    holdfast: { tone: "water", strength: [[at("holdfast", 0), 0.2], [at("holdfast", 0.1), 0]] },
  },
};

/** The header's elements that stay on screen over the whole story: the wordmark, and the chapter scale or its button. */
export type FixedElement = "wordmark" | "scale";

/** What stands behind the pointer where no text does: the reef, and the rest of the frame above the horizon and below it (lib/ground.ts pointsAtDark). */
export type SeenGround = "sky" | "sea" | "rock";

/** The wet reef stands dark in the thinning fog, over the pale sea, until the section's pale cut face takes its place. */
const darkReef = [at("low-water", 0.55), textStart("courses")] as const;

/**
 * Where the sea or the night stands behind them, by the screen's shape: there they take the lamp colour over the live
 * scene, elsewhere, over fog and bright sky, chart-ink (lib/ground.ts; docs/ART_DIRECTION.md, Page tone and palette).
 */
export const darkGrounds: Readonly<Record<"wide" | "portrait", Readonly<Record<FixedElement | SeenGround, readonly (readonly [from: number, to: number])[]>>>> = {
  wide: {
    // It stands on the text's scrim, whose tone goes over where Courses' text comes.
    wordmark: [[textStart("courses"), onward]],
    scale: [
      [at("foundation", 0.92), at("lantern", 0.295)],
      [at("lantern", 0.585), onward],
    ],
    // Fog and its scrim, then the sunlit sea under the text's; the sky is in the frame again as the lantern rises into it, bright until the sun is low.
    sky: [
      [textStart("courses"), at("lantern", 0.295)],
      [at("lantern", 0.585), onward],
    ],
    sea: [[textStart("courses"), onward]],
    rock: [darkReef],
  },
  portrait: {
    wordmark: [
      [at("courses", 0.05), at("lantern", 0.27)],
      [at("lantern", 0.75), onward],
    ],
    scale: [
      [at("courses", 0.05), at("lantern", 0.27)],
      [at("lantern", 0.75), onward],
    ],
    sky: [[at("lantern", 0.75), onward]],
    sea: [[textStart("foundation"), onward]],
    rock: [darkReef],
  },
};

/**
 * The scrim behind them, on wide screens at the right edge, under the chapter scale or its button (the wordmark stands on
 * the text's scrim there), on portrait along the top: its strength where it is whole, just enough for what passes there. Its tone goes with the scale's colour (darkGrounds):
 * fog under chart-ink, deeper water under lamp.
 */
export const edgeScrim: Readonly<Record<"wide" | "portrait", readonly Key[]>> = {
  wide: [
    [at("low-water", 0.7), 0],
    [at("low-water", 0.8), 0.27],
    [at("low-water", 0.88), 0.42],
    // The section opens and the dark sea in front of the reef comes to the margin.
    [at("foundation", 0), 0.52],
    [at("foundation", 0.1), 0.58],
    [at("foundation", 0.91), 0.58],
    // Whole where the button and the scale turn lamp (darkGrounds), before the bright morning sky.
    [at("foundation", 0.92), 0.7],
    [at("courses", 0.1), 0.66],
    // The surf round the reef.
    [at("courses", 0.4), 0.66],
    [at("courses", 0.62), 0.7],
    [at("courses", 0.75), 0.66],
    [at("courses", 0.9), 0.73],
    [at("shaft", 0.05), 0.68],
    [at("shaft", 0.4), 0.7],
    [at("shaft", 0.6), 0.6],
    [at("rooms", 0.7), 0.6],
    [at("rooms", 0.8), 0.68],
    [at("lantern", 0), 0.68],
    [at("lantern", 0.1), 0.6],
    [at("lantern", 0.29), 0.6],
    // The bright evening sky, which needs none until it dims.
    [at("lantern", 0.32), 0.55],
    [at("lantern", 0.4), 0.5],
    [at("lantern", 0.46), 0.42],
    [at("lantern", 0.52), 0.1],
    [at("lantern", 0.57), 0.1],
    [at("lantern", 0.59), 0.66],
    [at("lantern", 0.7), 0.64],
    [at("lantern", 0.95), 0.53],
    [at("climb", 0.01), 0.38],
    [at("climb", 0.1), 0.2],
    [at("climb", 0.2), 0],
  ],
  portrait: [
    [at("foundation", 0.72), 0],
    // The crane and its jib stand behind the button.
    [at("foundation", 0.8), 0.32],
    [at("foundation", 0.88), 0.5],
    [at("courses", 0.04), 0.62],
    [at("shaft", 0.2), 0.64],
    [at("rooms", 0), 0.6],
    [at("rooms", 0.22), 0.57],
    [at("rooms", 0.3), 0.61],
    [at("rooms", 0.58), 0.65],
    [at("rooms", 0.95), 0.63],
    [at("lantern", 0.06), 0.66],
    [at("lantern", 0.12), 0.36],
    [at("lantern", 0.2), 0.36],
    [at("lantern", 0.26), 0.47],
    // The bright evening sky.
    [at("lantern", 0.28), 0],
    [at("lantern", 0.7), 0],
    [at("lantern", 0.74), 0.16],
    [at("lantern", 0.76), 0.5],
    [at("lantern", 0.86), 0.5],
    [at("climb", 0.03), 0.42],
    [at("climb", 0.1), 0],
    // The storm's spray and foam.
    [at("holdfast", 0.2), 0],
    [at("holdfast", 0.28), 0.28],
    [at("holdfast", 0.64), 0.28],
    [at("holdfast", 0.72), 0],
  ],
};

/**
 * On wide screens narrower than layout.railingAspect the gallery's dark railing reaches under the scale while the
 * lantern stands before the bright evening sky: there the edge's scrim is at least this strong.
 */
export const railingScrim: readonly Key[] = [
  [at("lantern", 0.29), 0],
  [at("lantern", 0.36), 0.66],
  [at("lantern", 0.5), 0.74],
  [at("lantern", 0.583), 0.74],
  [at("lantern", 0.62), 0],
];

/**
 * On wide screens narrower than layout.cornerWidth the sound button reaches out of the edge's scrim, before the bright day
 * sea and sky: there it is at least this strong.
 */
export const cornerScrim: readonly Key[] = [
  [at("foundation", 0.91), 0],
  [at("foundation", 0.92), 0.77],
  [at("courses", 0.08), 0.77],
  [at("courses", 0.2), 0.72],
  [at("lantern", 0.08), 0.72],
  [at("lantern", 0.12), 0],
  [at("lantern", 0.58), 0],
  [at("lantern", 0.595), 0.7],
  [at("lantern", 0.85), 0.64],
  [at("lantern", 0.95), 0],
];
